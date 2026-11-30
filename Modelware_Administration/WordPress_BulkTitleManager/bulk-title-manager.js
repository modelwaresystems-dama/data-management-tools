/*!
 * Modelware Bulk Title Manager — bookmarklet / console build
 * v1.1.0 · 2026-11-30
 * Runs inside a logged-in wp-admin page. No install. Edits ONLY the Rank Math
 * SEO title (rank_math_title) via rankmath/v1/updateMeta. Never touches post
 * titles, slugs, URLs, content or meta descriptions.
 */
(function () {
	if ( window.__MW_BTM ) { window.__MW_BTM.focus(); return; }
	if ( ! ( window.wpApiSettings && window.wpApiSettings.nonce ) ) {
		alert( 'Open your WordPress admin (e.g. the Dashboard) first, then run this again.' );
		return;
	}
	var NONCE = window.wpApiSettings.nonce;
	var REST  = ( window.wpApiSettings.root || ( location.origin + '/wp-json/' ) ).replace( /\/+$/, '' ) + '/';
	var ORIGIN = location.origin;

	var STOP = { 'with':1,'and':1,'the':1,'a':1,'an':1,'of':1,'for':1,'to':1,'in':1,'on':1,'at':1,'by':1,'or':1,'&':1,'that':1,'this':1,'is':1,'are':1,'as':1,'but':1,'from':1,'into':1,'using':1,'via':1,'how':1,'when':1,'why':1,'your':1,'our':1,'my':1 };
	function cleanEnd( s ) {
		s = s.replace( /\s+with(?:\s+\S+){0,2}$/i, '' );
		var w = s.split( /\s+/ );
		while ( w.length > 1 && STOP[ w[ w.length - 1 ].toLowerCase().replace( /[^\w&]/g, '' ) ] ) { w.pop(); }
		return w.join( ' ' ).replace( /[\s,;:–—\-]+$/, '' ).trim();
	}
	function smart( raw ) {
		// Rule (v1.1.0): keep the FULL title — topic + speaker ("with …") + audience tier
		// ("for Data …") — and only drop the redundant "| Modelware Systems" site suffix.
		// Never removes a speaker or audience tier. cleanEnd/STOP retained for reference only.
		return String( raw || '' ).replace( /\s*\|\s*Modelware Systems\s*$/i, '' ).replace( /\s*\|\s*Modelware\s*$/i, '' ).trim();
	}
	function dec( s ) { var t = document.createElement( 'textarea' ); t.innerHTML = s; return t.value; }
	function esc( s ) { return String( s ).replace( /&/g,'&amp;' ).replace( /</g,'&lt;' ).replace( />/g,'&gt;' ); }
	function escA( s ) { return esc( s ).replace( /"/g,'&quot;' ); }
	function colorFor( n ) { return n <= 60 ? '#1f8a52' : ( n <= 65 ? '#b4690e' : '#c0392b' ); }

	var ov = document.createElement( 'div' );
	ov.id = 'mw-btm';
	ov.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#fff;overflow:auto;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#1d2430;padding:18px 22px 60px;';
	ov.innerHTML =
		'<div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap;position:sticky;top:0;background:#fff;padding:6px 0 12px;border-bottom:1px solid #e3e8ef;">' +
		'<strong style="font-size:18px;">Bulk Title Manager <span style="font-size:11px;color:#777;font-weight:normal;">v1.1.0 · 2026-11-30</span></strong>' +
		'<input id="mw-f" type="search" placeholder="Filter…" style="padding:6px 10px;width:260px;">' +
		'<label style="font-size:13px;"><input id="mw-over" type="checkbox"> only &gt;60</label>' +
		'<button id="mw-saveall" style="padding:6px 12px;cursor:pointer;">Save all changed</button>' +
		'<button id="mw-purge" style="padding:6px 12px;cursor:pointer;">Purge saved</button>' +
		'<span id="mw-stat" style="font-size:13px;color:#2271b1;"></span>' +
		'<button id="mw-close" style="margin-left:auto;padding:6px 12px;cursor:pointer;">Close ✕</button>' +
		'</div><div id="mw-body" style="padding-top:12px;font-size:13px;color:#555;">Loading posts &amp; pages…</div>';
	document.body.appendChild( ov );
	window.__MW_BTM = { focus: function () { ov.scrollIntoView(); } };
	document.getElementById( 'mw-close' ).onclick = function () { ov.remove(); window.__MW_BTM = null; };

	var rows = [], saved = [];
	function h( tag, attrs, html ) { var e = document.createElement( tag ); if ( attrs ) { for ( var k in attrs ) { e.setAttribute( k, attrs[ k ] ); } } if ( html != null ) { e.innerHTML = html; } return e; }

	function fetchAll( type ) {
		var acc = [], page = 1;
		function go() {
			return fetch( REST + 'wp/v2/' + type + '?per_page=100&page=' + page + '&status=publish&_fields=id,title,link', { credentials: 'same-origin', headers: { 'X-WP-Nonce': NONCE } } )
				.then( function ( r ) { var tot = parseInt( r.headers.get( 'X-WP-TotalPages' ) || '1', 10 ); return r.json().then( function ( b ) { acc = acc.concat( b.map( function ( p ) { return { id: p.id, full: dec( p.title.rendered ), url: p.link, type: type }; } ) ); if ( page < tot ) { page++; return go(); } return acc; } ); } );
		}
		return go();
	}

	Promise.all( [ fetchAll( 'posts' ), fetchAll( 'pages' ) ] ).then( function ( res ) {
		var items = res[ 0 ].concat( res[ 1 ] );
		render( items );
		loadCurrent( items );
	} ).catch( function ( e ) { document.getElementById( 'mw-body' ).textContent = 'Failed to load: ' + e.message; } );

	function render( items ) {
		var body = document.getElementById( 'mw-body' );
		body.innerHTML = '';
		var t = h( 'table', { style: 'border-collapse:collapse;width:100%;' } );
		t.innerHTML = '<thead><tr style="text-align:left;border-bottom:2px solid #e3e8ef;">' +
			'<th style="padding:6px;">ID</th><th style="padding:6px;">Full title (unchanged)</th><th style="padding:6px;">Current live &lt;title&gt;</th><th style="padding:6px;width:30%;">New SEO title</th><th style="padding:6px;">Len</th><th style="padding:6px;">Actions</th></tr></thead>';
		var tb = h( 'tbody' ); t.appendChild( tb ); body.appendChild( t );
		items.forEach( function ( it ) {
			var tr = h( 'tr', { style: 'border-bottom:1px solid #eef2f7;vertical-align:top;' } );
			tr.innerHTML =
				'<td style="padding:6px;"><a href="' + it.url + '" target="_blank" rel="noopener">' + it.id + '</a><br><span style="color:#999;font-size:11px;">' + it.type + '</span></td>' +
				'<td style="padding:6px;">' + esc( it.full ) + '</td>' +
				'<td style="padding:6px;color:#666;" class="mw-cur">…</td>' +
				'<td style="padding:6px;"><input class="mw-in" style="width:100%;padding:5px 8px;" placeholder="(uses default)"></td>' +
				'<td style="padding:6px;font-weight:700;" class="mw-len">—</td>' +
				'<td style="padding:6px;white-space:nowrap;"><button class="mw-sg" style="cursor:pointer;">Suggest</button> <button class="mw-sv" style="cursor:pointer;">Save</button><div class="mw-rs" style="font-size:11px;margin-top:3px;"></div></td>';
			tb.appendChild( tr );
			var rec = { it: it, tr: tr, input: tr.querySelector( '.mw-in' ), len: tr.querySelector( '.mw-len' ), cur: tr.querySelector( '.mw-cur' ), rs: tr.querySelector( '.mw-rs' ), dirty: false };
			rows.push( rec );
			function rl() { var v = rec.input.value.trim(); if ( ! v ) { rec.len.textContent = '—'; rec.len.style.color = '#999'; return; } rec.len.textContent = v.length; rec.len.style.color = colorFor( v.length ); }
			rec.input.addEventListener( 'input', function () { rec.dirty = true; rl(); } );
			tr.querySelector( '.mw-sg' ).onclick = function () { rec.input.value = smart( rec.it.full ); rec.dirty = true; rl(); };
			tr.querySelector( '.mw-sv' ).onclick = function () { saveRow( rec ); };
		} );
		document.getElementById( 'mw-body' ).insertAdjacentHTML( 'afterbegin', '<p style="color:#555;margin:0 0 10px;">' + items.length + ' posts &amp; pages. Edit the <b>New SEO title</b> (blank = site default). Green ≤60, amber 61–65, red &gt;65. Save writes only the Rank Math SEO title.</p>' );
		wireFilters();
	}

	function loadCurrent( items ) {
		var i = 0, conc = 6, done = 0;
		function next() {
			if ( i >= items.length ) { return; }
			var rec = rows[ i ], it = items[ i ]; i++;
			fetch( it.url + ( it.url.indexOf( '?' ) < 0 ? '?' : '&' ) + 'cb=' + Date.now(), { credentials: 'omit' } )
				.then( function ( r ) { return r.text(); } )
				.then( function ( html ) { var m = html.match( /<title[^>]*>([^<]*)<\/title>/i ); var cur = m ? dec( m[ 1 ] ).trim() : ''; if ( rec ) { rec.cur.textContent = cur; rec.input.placeholder = cur || '(uses default)'; } } )
				.catch( function () {} )
				.then( function () { done++; document.getElementById( 'mw-stat' ).textContent = 'Loaded current titles ' + done + '/' + items.length; next(); } );
		}
		for ( var k = 0; k < conc; k++ ) { next(); }
	}

	function saveRow( rec ) {
		rec.rs.textContent = 'saving…'; rec.rs.style.color = '#2271b1';
		return fetch( REST + 'rankmath/v1/updateMeta', { method: 'POST', credentials: 'same-origin', headers: { 'X-WP-Nonce': NONCE, 'Content-Type': 'application/json' }, body: JSON.stringify( { objectID: rec.it.id, objectType: 'post', meta: { rank_math_title: rec.input.value.trim() } } ) } )
			.then( function ( r ) { if ( r.ok ) { rec.rs.textContent = 'saved'; rec.rs.style.color = '#1f8a52'; rec.dirty = false; if ( saved.indexOf( rec.it.url ) < 0 ) { saved.push( rec.it.url ); } } else { rec.rs.textContent = 'failed (' + r.status + ')'; rec.rs.style.color = '#c0392b'; } return r.ok; } )
			.catch( function () { rec.rs.textContent = 'error'; rec.rs.style.color = '#c0392b'; return false; } );
	}

	document.getElementById( 'mw-saveall' ).onclick = function () {
		var ch = rows.filter( function ( r ) { return r.dirty; } ), st = document.getElementById( 'mw-stat' );
		if ( ! ch.length ) { st.textContent = 'Nothing changed.'; return; }
		var i = 0, ok = 0; st.textContent = 'Saving ' + ch.length + '…';
		( function nx() { if ( i >= ch.length ) { st.textContent = 'Saved ' + ok + '/' + ch.length + '. Now click “Purge saved”.'; return; } saveRow( ch[ i ] ).then( function ( r ) { if ( r ) { ok++; } i++; nx(); } ); } )();
	};

	document.getElementById( 'mw-purge' ).onclick = function () {
		var st = document.getElementById( 'mw-stat' );
		if ( ! saved.length ) { st.textContent = 'Nothing to purge yet.'; return; }
		if ( ! ( window.ALPurgeCacheTools && window.ALPurgeCacheTools.ajaxUrl ) ) { st.textContent = 'AirLift purge not available on this page — purge manually.'; return; }
		var t = window.ALPurgeCacheTools, fd = new FormData();
		fd.append( 'action', 'al_purge_urls' ); fd.append( 'nonce', t.nonce ); fd.append( 'scope', 'urls' ); fd.append( 'urls', saved.join( '\n' ) );
		st.textContent = 'Purging ' + saved.length + '…';
		fetch( t.ajaxUrl, { method: 'POST', credentials: 'same-origin', body: fd } ).then( function ( r ) { return r.json(); } ).then( function ( j ) { st.textContent = j && j.success ? ( 'Purge queued for ' + saved.length + ' URLs (live in ~1 min).' ) : 'Purge response unclear.'; } ).catch( function () { st.textContent = 'Purge failed.'; } );
	};

	function wireFilters() {
		var f = document.getElementById( 'mw-f' ), ov2 = document.getElementById( 'mw-over' );
		function apply() { var q = f.value.toLowerCase(); rows.forEach( function ( r ) { var v = r.input.value.trim() || r.cur.textContent; var mt = ( r.it.full + ' ' + r.it.id ).toLowerCase().indexOf( q ) !== -1; var mo = ! ov2.checked || ( v && v.length > 60 ); r.tr.style.display = ( mt && mo ) ? '' : 'none'; } ); }
		f.addEventListener( 'input', apply ); ov2.addEventListener( 'change', apply );
	}
})();
