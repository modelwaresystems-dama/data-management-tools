<?php
/**
 * Plugin Name: Modelware Bulk Title Manager
 * Description: Bulk-manage Rank Math SEO titles across all posts and pages, with the full (unchanged) title for reference, live character counts, a smart-trim suggestion, and direct save. Does not touch post titles, slugs, URLs or content.
 * Version:     1.0.0
 * Author:      Modelware Systems
 * Build:       2026-11-30
 */

if ( ! defined( 'ABSPATH' ) ) { exit; }

const MW_BTM_VERSION = '1.0.0';
const MW_BTM_BUILD   = '2026-11-30';

add_action( 'admin_menu', function () {
	add_management_page(
		'Bulk Title Manager',
		'Bulk Title Manager',
		'manage_options',
		'mw-bulk-titles',
		'mw_btm_render_page'
	);
} );

function mw_btm_render_page() {
	if ( ! current_user_can( 'manage_options' ) ) {
		wp_die( 'Insufficient permissions.' );
	}

	$items = array();
	$q = new WP_Query( array(
		'post_type'      => array( 'post', 'page' ),
		'post_status'    => 'publish',
		'posts_per_page' => -1,
		'orderby'        => 'date',
		'order'          => 'DESC',
		'no_found_rows'  => true,
	) );
	foreach ( $q->posts as $p ) {
		$items[] = array(
			'id'   => $p->ID,
			'type' => $p->post_type,
			'full' => html_entity_decode( get_the_title( $p ), ENT_QUOTES ),
			'seo'  => (string) get_post_meta( $p->ID, 'rank_math_title', true ),
			'url'  => get_permalink( $p->ID ),
		);
	}

	$data = array(
		'items'    => $items,
		'nonce'    => wp_create_nonce( 'wp_rest' ),
		'restBase' => esc_url_raw( rest_url() ),
		'site'     => get_bloginfo( 'name' ),
		'version'  => MW_BTM_VERSION,
		'build'    => MW_BTM_BUILD,
	);
	?>
	<div class="wrap">
		<h1>Bulk Title Manager <span style="font-size:12px;color:#666;font-weight:normal;">v<?php echo esc_html( MW_BTM_VERSION ); ?> &middot; <?php echo esc_html( MW_BTM_BUILD ); ?></span></h1>
		<p style="max-width:820px;color:#444;">Edit the <strong>SEO title</strong> (the <code>&lt;title&gt;</code> tag shown in Google / AI results). The <em>full title</em> column is your post's real title, H1 and the words in its URL &mdash; this tool never changes those, your content, or your slugs. An empty SEO title means the post uses the site default (full title + site name). Green &le;60, amber 61&ndash;65, red &gt;65 characters.</p>

		<p>
			<input type="search" id="mw-btm-search" placeholder="Filter by title or ID&hellip;" style="width:320px;padding:6px 10px;" />
			<label style="margin-left:14px;"><input type="checkbox" id="mw-btm-over" /> Only show titles over 60</label>
			<button class="button button-primary" id="mw-btm-saveall" style="margin-left:14px;">Save all changed</button>
			<span id="mw-btm-status" style="margin-left:12px;color:#2271b1;"></span>
		</p>

		<table class="widefat striped" id="mw-btm-table">
			<thead>
				<tr>
					<th style="width:70px;">ID</th>
					<th>Full title (unchanged)</th>
					<th style="width:38%;">SEO title (editable)</th>
					<th style="width:70px;">Len</th>
					<th style="width:160px;">Actions</th>
				</tr>
			</thead>
			<tbody></tbody>
		</table>

		<script type="application/json" id="mw-btm-data"><?php echo wp_json_encode( $data ); ?></script>
		<script>
		( function () {
			var D = JSON.parse( document.getElementById( 'mw-btm-data' ).textContent );
			var STOP = { 'with':1,'and':1,'the':1,'a':1,'an':1,'of':1,'for':1,'to':1,'in':1,'on':1,'at':1,'by':1,'or':1,'&':1,'that':1,'this':1,'is':1,'are':1,'as':1,'but':1,'from':1,'into':1,'using':1,'via':1,'how':1,'when':1,'why':1,'your':1,'our':1,'my':1 };

			function cleanEnd( s ) {
				s = s.replace( /\s+with(?:\s+\S+){0,2}$/i, '' );
				var w = s.split( /\s+/ );
				while ( w.length > 1 && STOP[ w[ w.length - 1 ].toLowerCase().replace( /[^\w&]/g, '' ) ] ) { w.pop(); }
				return w.join( ' ' ).replace( /[\s,;:–—\-]+$/, '' ).trim();
			}
			function smart( raw ) {
				var t = String( raw || '' ).replace( /\s*\|\s*Modelware Systems\s*$/i, '' ).replace( /\s*\|\s*Modelware\s*$/i, '' ).trim();
				if ( t.length <= 65 ) { return t; }
				var hook = t.match( /^(.{20,62}?)\s*[:–—-]\s/ );
				if ( hook ) { return cleanEnd( hook[ 1 ].trim() ); }
				var cut = t.slice( 0, 65 ).replace( /\s+\S*$/, '' ).trim();
				return cleanEnd( cut );
			}
			function effective( it ) { return it.seo && it.seo.trim() ? it.seo : ( it.full + ' | ' + D.site ); }
			function colorFor( n ) { return n <= 60 ? '#1f8a52' : ( n <= 65 ? '#b4690e' : '#c0392b' ); }

			var tbody = document.querySelector( '#mw-btm-table tbody' );
			var rows = [];

			D.items.forEach( function ( it ) {
				var tr = document.createElement( 'tr' );
				var eff = effective( it );
				tr.innerHTML =
					'<td><a href="' + it.url + '" target="_blank" rel="noopener">' + it.id + '</a><br><span style="color:#888;font-size:11px;">' + it.type + '</span></td>' +
					'<td style="font-size:13px;color:#333;">' + escapeHtml( it.full ) + '</td>' +
					'<td><input type="text" class="mw-seo" value="' + escapeAttr( it.seo || '' ) + '" placeholder="' + escapeAttr( eff ) + '" style="width:100%;padding:5px 8px;"></td>' +
					'<td class="mw-len" style="font-weight:700;"></td>' +
					'<td><button class="button mw-suggest" type="button">Suggest</button> <button class="button button-primary mw-save" type="button">Save</button><div class="mw-rowstatus" style="font-size:11px;margin-top:3px;"></div></td>';
				tbody.appendChild( tr );
				var rec = { it: it, tr: tr, input: tr.querySelector( '.mw-seo' ), len: tr.querySelector( '.mw-len' ), status: tr.querySelector( '.mw-rowstatus' ), dirty: false };
				rows.push( rec );

				function refreshLen() {
					var v = rec.input.value.trim() ? rec.input.value : eff;
					rec.len.textContent = v.length;
					rec.len.style.color = colorFor( v.length );
				}
				refreshLen();
				rec.input.addEventListener( 'input', function () { rec.dirty = true; refreshLen(); } );
				tr.querySelector( '.mw-suggest' ).addEventListener( 'click', function () { rec.input.value = smart( it.full ); rec.dirty = true; refreshLen(); } );
				tr.querySelector( '.mw-save' ).addEventListener( 'click', function () { saveRow( rec ); } );
			} );

			function saveRow( rec ) {
				rec.status.textContent = 'saving…'; rec.status.style.color = '#2271b1';
				return fetch( D.restBase + 'rankmath/v1/updateMeta', {
					method: 'POST', credentials: 'same-origin',
					headers: { 'X-WP-Nonce': D.nonce, 'Content-Type': 'application/json' },
					body: JSON.stringify( { objectID: rec.it.id, objectType: 'post', meta: { rank_math_title: rec.input.value.trim() } } )
				} ).then( function ( r ) {
					if ( r.ok ) { rec.status.textContent = 'saved'; rec.status.style.color = '#1f8a52'; rec.dirty = false; rec.it.seo = rec.input.value.trim(); }
					else { rec.status.textContent = 'failed (' + r.status + ')'; rec.status.style.color = '#c0392b'; }
					return r.ok;
				} ).catch( function () { rec.status.textContent = 'error'; rec.status.style.color = '#c0392b'; return false; } );
			}

			document.getElementById( 'mw-btm-saveall' ).addEventListener( 'click', function () {
				var changed = rows.filter( function ( r ) { return r.dirty; } );
				var st = document.getElementById( 'mw-btm-status' );
				if ( ! changed.length ) { st.textContent = 'Nothing changed.'; return; }
				st.textContent = 'Saving ' + changed.length + '…';
				var i = 0, okc = 0;
				( function next() {
					if ( i >= changed.length ) { st.textContent = 'Saved ' + okc + ' of ' + changed.length + '. Purge your cache to see changes live.'; return; }
					saveRow( changed[ i ] ).then( function ( ok ) { if ( ok ) { okc++; } i++; next(); } );
				} )();
			} );

			var search = document.getElementById( 'mw-btm-search' );
			var overOnly = document.getElementById( 'mw-btm-over' );
			function applyFilter() {
				var qv = search.value.toLowerCase();
				rows.forEach( function ( r ) {
					var v = r.input.value.trim() ? r.input.value : effective( r.it );
					var matchText = ( r.it.full + ' ' + r.it.id ).toLowerCase().indexOf( qv ) !== -1;
					var matchOver = ! overOnly.checked || v.length > 60;
					r.tr.style.display = ( matchText && matchOver ) ? '' : 'none';
				} );
			}
			search.addEventListener( 'input', applyFilter );
			overOnly.addEventListener( 'change', applyFilter );

			function escapeHtml( s ) { return String( s ).replace( /&/g, '&amp;' ).replace( /</g, '&lt;' ).replace( />/g, '&gt;' ); }
			function escapeAttr( s ) { return escapeHtml( s ).replace( /"/g, '&quot;' ); }
		} )();
		</script>
	</div>
	<?php
}
