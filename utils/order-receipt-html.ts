import {
  getOrderDeliveryStatus,
  getOrderShippingLabel,
  getPickupPlaceLabel,
  getStatusLabel,
  orderHasPickupNotice,
  type Order,
  type OrderLine,
} from '@/services/order-api';
import { formatPrice } from '@/types/product';
import { formatMyanmarDateTime } from '@/utils/datetime';

function escHtml(value: string) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function row(label: string, value: string) {
  return `<div class="row"><div class="label">${escHtml(label)}</div><div class="value">${escHtml(value)}</div></div>`;
}

export function formatOrderReceiptHtml(
  order: Order,
  lines: OrderLine[],
  t: (key: string) => string,
) {
  const deliveryStatus = getOrderDeliveryStatus(order);
  const isPickup = orderHasPickupNotice(order);
  const pickupPlace = getPickupPlaceLabel(order, t('orderDetail.pickupPoint'));
  const shipping = getOrderShippingLabel(order);
  const shopName = String(order.shop_name || 'QR Shop').trim() || 'QR Shop';

  const itemRows = lines
    .map((line) => {
      const qty = `${t('orderDetail.qty')}: ${line.product_uom_qty} × ${formatPrice(line.price_unit)}`;
      return `<div class="item"><div class="item-top"><div class="item-name">${escHtml(line.name)}</div><div class="item-total">${escHtml(formatPrice(line.price_subtotal))}</div></div><div class="item-meta">${escHtml(qty)}</div></div>`;
    })
    .join('');

  const addressBlock = isPickup
    ? row(t('orderDetail.pickupPoint'), pickupPlace || t('orderDetail.pickupPoint'))
    : shipping
      ? row(t('orderDetail.deliveryAddress'), shipping)
      : '';
  const notes = String(order.x_studio_delivery_notes || '').trim();
  const notesBlock = !isPickup && notes ? row(t('orderDetail.deliveryNotes'), notes) : '';
  const dateBlock = order.x_studio_preferred_delivery_date
    ? row(t('orderDetail.deliveryDate'), String(order.x_studio_preferred_delivery_date))
    : '';

  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1"/>
  <title>${escHtml(order.name)}</title>
  <style>
    html, body { margin: 0; padding: 0; background: #fff; color: #111; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; width: 360px; padding: 20px 18px 24px; box-sizing: border-box; }
    h1 { margin: 0; font-size: 18px; }
    .shop { color: #0d9488; font-size: 12px; font-weight: 700; letter-spacing: 0.4px; text-transform: uppercase; }
    .muted { color: #6b7280; font-size: 12px; margin-top: 4px; }
    .order { font-size: 22px; font-weight: 800; margin: 6px 0 2px; }
    .status { display: inline-block; margin-top: 8px; border: 1px solid #0d9488; color: #0d9488; border-radius: 999px; padding: 4px 10px; font-size: 11px; font-weight: 700; }
    .row { margin-top: 12px; }
    .label { color: #6b7280; font-size: 12px; font-weight: 600; }
    .value { margin-top: 3px; font-size: 14px; font-weight: 600; white-space: pre-wrap; }
    .section { margin-top: 18px; font-size: 15px; font-weight: 800; }
    .item { border-top: 1px solid #e5e7eb; padding: 10px 0; }
    .item-top { display: flex; justify-content: space-between; gap: 12px; }
    .item-name { font-size: 14px; font-weight: 600; }
    .item-total { font-size: 14px; font-weight: 700; color: #0d9488; white-space: nowrap; }
    .item-meta { margin-top: 4px; color: #6b7280; font-size: 12px; }
    .total { margin-top: 8px; font-size: 18px; font-weight: 800; color: #0d9488; }
  </style>
</head>
<body>
  <div class="shop">${escHtml(shopName)}</div>
  <div class="order">${escHtml(order.name)}</div>
  <div class="muted">${escHtml(t('orderDetail.orderNumber'))}</div>
  <div class="status">${escHtml(getStatusLabel(order.state, t, deliveryStatus))}</div>
  ${row(t('orderDetail.date'), formatMyanmarDateTime(order.date_order))}
  ${addressBlock}
  ${notesBlock}
  ${dateBlock}
  <div class="section">${escHtml(t('orderDetail.items'))}</div>
  ${itemRows}
  <div class="row">
    <div class="label">${escHtml(t('orderDetail.total'))}</div>
    <div class="total">${escHtml(formatPrice(order.amount_total))}</div>
  </div>
</body>
</html>`;
}

export function orderReceiptFilename(orderName: string) {
  const code = String(orderName || 'order').replace(/[^\w.-]+/g, '-');
  return `QR-Shop-order-${code}.jpg`;
}
