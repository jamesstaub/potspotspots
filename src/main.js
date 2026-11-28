// Small progressive-enhancement layer. The site works without it except
// for checkout, which needs PayPal's script anyway.
(() => {
  const SITE = window.SITE || {};
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];
  const money = (n) => `$${Number(n).toFixed(2)}`;

  // ---- mobile nav ----
  const toggle = $('.nav-toggle');
  const nav = $('#site-nav');
  toggle?.addEventListener('click', () => {
    const open = nav.classList.toggle('open');
    toggle.setAttribute('aria-expanded', open);
    toggle.textContent = open ? 'Close' : 'Menu';
  });

  // ---- shop filters ----
  $$('[data-filter]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const f = btn.dataset.filter;
      $$('[data-filter]').forEach((b) => b.setAttribute('aria-pressed', b === btn));
      $$('.grid .card').forEach((card) => (card.hidden = f !== '*' && card.dataset.category !== f));
    }),
  );

  // ---- checkout ----
  const dialog = $('#checkout');
  let current = null;
  let paypalLoading = null;
  let renderSeq = 0;

  function delivery() {
    return $('input[name="delivery"]:checked', dialog)?.value || 'usps';
  }

  function totals() {
    const ship = delivery() === 'pickup' ? 0 : Number(current.shipping || 0);
    return { ship, total: Number(current.price) + ship };
  }

  function updateTotals() {
    const { ship, total } = totals();
    $('.co-price', dialog).textContent = money(current.price);
    $('.co-ship', dialog).textContent = ship ? money(ship) : 'Free';
    $('.co-total', dialog).textContent = money(total);
  }

  // PayPal's SDK is only loaded the first time someone opens checkout,
  // so it never costs anything on page load.
  function loadPayPal() {
    if (!SITE.paypalClientId) return Promise.resolve(null);
    paypalLoading ||= new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(SITE.paypalClientId)}&currency=USD`;
      s.onload = () => resolve(window.paypal);
      s.onerror = reject;
      document.head.append(s);
    });
    return paypalLoading;
  }

  async function renderPayButton() {
    const slot = $('#paypal-buttons', dialog);
    slot.innerHTML = '';
    const seq = ++renderSeq;
    const paypal = await loadPayPal().catch(() => null);
    if (seq !== renderSeq) return; // a newer render (delivery toggled) superseded this one
    if (!paypal) {
      // Prototype mode: no client ID set in Site_Copy.
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'paypal-mock';
      b.textContent = 'PayPal (not configured yet)';
      b.addEventListener('click', () => alert(`Prototype: would charge ${money(totals().total)} for ${current.title} (${delivery()}).`));
      slot.append(b);
      return;
    }
    paypal
      .Buttons({
        style: { color: 'black', shape: 'rect', label: 'pay' },
        createOrder: (_, actions) => {
          const { ship, total } = totals();
          return actions.order.create({
            purchase_units: [{
              reference_id: current.id,
              description: `${current.title} (${delivery() === 'pickup' ? 'Studio pickup' : 'USPS'})`,
              amount: {
                currency_code: 'USD',
                value: total.toFixed(2),
                breakdown: {
                  item_total: { currency_code: 'USD', value: Number(current.price).toFixed(2) },
                  shipping: { currency_code: 'USD', value: ship.toFixed(2) },
                },
              },
            }],
            application_context: { shipping_preference: delivery() === 'pickup' ? 'NO_SHIPPING' : 'GET_FROM_FILE' },
          });
        },
        onApprove: (_, actions) =>
          actions.order.capture().then(() => {
            slot.innerHTML = '<p class="form-status">Thank you! Your order is confirmed and a receipt is on its way.</p>';
          }),
      })
      .render(slot);
  }

  $$('[data-buy]').forEach((btn) =>
    btn.addEventListener('click', () => {
      current = JSON.parse(btn.dataset.buy);
      $('#co-title', dialog).textContent = current.title;
      const im = $('.co-img img', dialog);
      im.src = current.img || '';
      im.alt = current.title;
      $('.co-ship-cost', dialog).textContent = `${money(current.shipping)} · tracked, insured`;
      $('input[value="usps"]', dialog).checked = true;
      updateTotals();
      dialog.showModal();
      renderPayButton();
    }),
  );
  dialog?.addEventListener('change', (e) => {
    if (e.target.name === 'delivery') {
      updateTotals();
      renderPayButton(); // shipping preference is fixed per button render
    }
  });
  dialog?.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close(); // click on backdrop
  });

  // ---- urn form mode switch ----
  $$('form[data-mode]').forEach((form) => {
    form.addEventListener('change', (e) => {
      if (e.target.name === 'mode') form.dataset.mode = e.target.value;
    });
  });

  // ---- prefill custom order from gallery / sold items ----
  const params = new URLSearchParams(location.search);
  const ref = params.get('ref');
  const refField = $('[data-prefill="ref"]');
  if (ref && refField) {
    const title = params.get('title');
    refField.value = `I'd like something similar to: ${title ? `${title} ` : ''}(${ref})\n\n`;
  }

  // ---- forms -> Apps Script ----
  $$('form[data-form]').forEach((form) =>
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const status = $('.form-status', form);
      status.classList.remove('error');
      if (!form.checkValidity()) {
        form.reportValidity();
        return;
      }
      // Drop fields hidden by the urn mode switch.
      const data = new FormData(form);
      $$('.order-only, .consult-only', form).forEach((el) => {
        if (getComputedStyle(el).display === 'none') $$('[name]', el).forEach((f) => data.delete(f.name));
      });
      const btn = $('button[type="submit"]', form);
      btn.disabled = true;
      try {
        if (SITE.formEndpoint) {
          // Apps Script web apps don't send CORS headers; no-cors still delivers the POST.
          await fetch(SITE.formEndpoint, { method: 'POST', mode: 'no-cors', body: data });
        } else {
          console.info('Prototype: form endpoint not configured. Would send:', Object.fromEntries(data));
          await new Promise((r) => setTimeout(r, 400));
        }
        form.reset();
        if (form.dataset.mode) form.dataset.mode = 'consult';
        status.textContent = 'Thank you. Your message has been sent, and I will be in touch within two days.';
      } catch {
        status.classList.add('error');
        status.textContent = 'Something went wrong sending your message. Please try again or email the studio directly.';
      } finally {
        btn.disabled = false;
      }
    }),
  );
})();
