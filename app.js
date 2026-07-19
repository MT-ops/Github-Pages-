/* =============================================================
   app.js ― フェイクドアLPの最小限のインタラクション
   1) sticky-bottom CTA の表示制御（ヒーローを過ぎたら出す／フォーム表示中は隠す）
   2) フォーム送信 → Lead イベントを dataLayer に push → thanks.html へ遷移
      （= 主KPI「価格提示後コミット率」の計測地点）
   依存なし・vanilla JS。<script defer> で読み込み。
   ============================================================= */
(function () {
  'use strict';

  /* ドア識別の単一ソース: <body data-door="A">。ドアB複製時は index.html の body の値を変えるだけでよい。
     （app.js・thanks.html にハードコードせず、ここから読む＝差し替え漏れによる集計汚染を構造的に防ぐ） */
  var DOOR = (document.body && document.body.getAttribute('data-door')) || 'A';

  /* ---------- 1. sticky-bottom CTA ---------- */
  var sticky = document.getElementById('sticky-cta');
  var hero = document.querySelector('.hero');
  var signup = document.getElementById('signup');
  var footer = document.querySelector('.site-footer');

  function inView(el) {
    if (!el) return false;
    var r = el.getBoundingClientRect();
    return r.top < window.innerHeight && r.bottom > 0;
  }

  function toggleSticky() {
    if (!sticky) return;
    var showAfter = hero ? hero.offsetTop + hero.offsetHeight * 0.6 : 400;
    var scrolled = window.pageYOffset || document.documentElement.scrollTop;

    // フォーム（登録セクション）またはフッターが画面内にある間は sticky を隠す
    // （重複訴求を避け、フッターの法務リンク／CTAへの重なり・タップ阻害も防ぐ）
    var visible = scrolled > showAfter && !inView(signup) && !inView(footer);
    sticky.classList.toggle('is-visible', visible);
    sticky.setAttribute('aria-hidden', visible ? 'false' : 'true');
    // 非表示時はキーボード/スクリーンリーダのフォーカス対象から外す（WCAG: aria-hidden内にフォーカス可能要素を残さない）。
    // CSSは transform で画面外に置くだけなので inert を併用して「見えないボタン」へのタブ移動を防ぐ。
    sticky.toggleAttribute('inert', !visible);
  }

  var ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(function () {
      toggleSticky();
      ticking = false;
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  toggleSticky();

  /* ---------- 2. フォーム送信 → Lead 発火 → thanks 遷移 ---------- */
  var form = document.getElementById('lead-form');
  if (form) {
    form.addEventListener('submit', function (e) {
      // ハニーポット（bot対策）: 非表示の company に値があれば bot とみなし、計測せず破棄
      var honeypot = form.querySelector('#company');
      if (honeypot && honeypot.value) {
        e.preventDefault();
        return;
      }

      // 簡易バリデーション（必須項目）
      // ★重大バグ修正: <form novalidate> のためブラウザ標準の制約UIも送信ブロックも働かない。
      //   以前はここで preventDefault せず return していたため、空メール/未同意でも
      //   ネイティブ送信（GET）が走り thanks.html に到達＝主KPI（登録完了）が無効submitで水増しされた。
      //   → 不正時は必ず preventDefault し、JS主導で reportValidity() のUIを出して送信を止める。
      var email = form.querySelector('#email');
      var consent = form.querySelector('#consent');
      if (!email.value || !email.checkValidity() || (consent && !consent.checked)) {
        e.preventDefault();
        if (typeof form.reportValidity === 'function') {
          form.reportValidity(); // novalidate 下でもJSからバリデーションUIを明示表示
        }
        return; // Lead は発火させない＝KPIを無効submitで汚さない
      }

      /*
        計測: Lead イベントを dataLayer に push（GTM/GA4 でコンバージョン設定）。
        ★KPI精度の注意（要・人手）:
          本サンプルは送信先未接続のため、submit＝成功とみなして Lead を発火し thanks.html へ遷移する。
          Formspree/Tally 等に実送信する場合は、送信エラーでも Lead が発火して
          コミット率が水増しされるのを防ぐため、下記 push を必ず「送信成功（success）コールバック内」に移すこと。
          例）fetch(action,{method:'POST',body:new FormData(form)})
                .then(function(res){ if(res.ok){ /* ここで Lead push */ location.href='thanks.html'; } });
      */
      // 副KPI＝価格提示後の購入意向。任意2択ラジオ（value="1"=予約したい / "0"=情報だけ / 未選択=無回答）。
      // 既定は未選択のため、3値（yes / no / unanswered）で解像度高く集計できる。
      var reserveChecked = form.querySelector('input[name="reserve"]:checked');
      var reserveValue = reserveChecked ? reserveChecked.value : '';   // '1' | '0' | ''（無回答）
      var reserveIntent = reserveValue === '1';

      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({
        event: 'Lead',                 // ← GTM側でトリガーに使用（主KPI＝メール登録。ただし無料特典で希釈される点に注意）
        form_id: 'lead-form',
        // role（立場）は登録後アンケート（thanks.html）へ移設し、コミット地点の摩擦を削減（レビュー3・重大C）。
        // 属性は事後の role_survey イベントで拾う。
        reserve_intent: reserveIntent, // 副KPI（実質の判定主軸）: 価格文脈での購入意向
        reserve_choice: reserveValue,  // 'yes(1)/no(0)/無回答('')' の3値で希釈補正しつつ集計
        door: DOOR                     // ドア識別（A/B比較用）。値は body[data-door] 単一ソースから取得
      });
      // 「予約したい」を選んだ時のみ独立イベントも送る（GTMで別コンバージョンとして集計しやすくする）
      if (reserveIntent) {
        window.dataLayer.push({ event: 'reserve_intent', form_id: 'lead-form', door: DOOR });
      }
      // 例）Meta Pixel を使う場合: if (window.fbq) fbq('track', 'Lead');

      // ドア値を thanks.html へ引き継ぐ（URLに載せずPII/履歴を汚さない）。
      // これで body[data-door] が index/thanks 両ページを通じた唯一のソースになる。
      try { sessionStorage.setItem('door', DOOR); } catch (e) {}

      // 今回のサンプル（送信先未接続）: 実送信せず thanks.html へ遷移して計測地点に到達させる。
      e.preventDefault();

      // dataLayer への push が発火する猶予を少し置いてから遷移
      var go = function () { window.location.href = 'thanks.html'; };
      setTimeout(go, 250);
    });
  }
})();
