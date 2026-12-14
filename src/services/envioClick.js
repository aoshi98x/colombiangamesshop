// src/services/envioClick.js
import { ORIGIN_CITY } from '../data/colombianCities';

export const APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbzbRTgtBgG6mEURxF44CsSZ3cSas8JY_M5-26lZnkUcIeaLaAHjwq6REpoEFrbBZxc8/exec";

const postToAppsScript = async (payload) => {
    const response = await fetch(APPS_SCRIPT_URL, {
        method: 'POST',
        body: JSON.stringify(payload),
        headers: {
            'Content-Type': 'text/plain;charset=utf-8',
        },
    });
    return await response.json();
};

/**
 * Estima el peso (kg) y dimensiones (cm) del paquete a partir de los productos del carrito.
 * Para Envíoclick Colombia se recomienda enviar al menos 1 kg y caja mínima de 15x10x5 cm
 * para compatibilidad con todas las transportadoras.
 */
export const estimatePackageFromCart = (cart = []) => {
    let totalWeight = 0;
    let hasSealedOrBox = false;
    let totalQty = 0;

    cart.forEach((item) => {
        const qty = Number(item.quantity) || 1;
        totalQty += qty;

        const text = `${item.name || ''} ${item.condition || ''} ${item.rarity || ''} ${item.tcg || ''}`.toLowerCase();
        const isSealed = text.includes('sellado') || text.includes('caja') || text.includes('box') || text.includes('etb') || text.includes('tin') || text.includes('deck');
        const isAccessory = text.includes('accesorio') || text.includes('carpeta') || text.includes('playmat') || text.includes('deck box');

        if (isSealed || isAccessory) {
            hasSealedOrBox = true;
            totalWeight += 0.45 * qty;
        } else {
            // Cartas sueltas (singles) con sleeve, toploader y sobre acolchado
            totalWeight += 0.05 * qty;
        }
    });

    // Peso mínimo 1 kg para compatibilidad estándar con transportadoras en Envíoclick
    const weight = Math.max(1, Number(totalWeight.toFixed(2)));

    if (hasSealedOrBox || totalQty > 15) {
        return {
            weight,
            length: 25,
            width: 20,
            height: 12
        };
    }

    return {
        weight,
        length: 18,
        width: 14,
        height: 5
    };
};

/**
 * Cotiza tarifas de envío con Envíoclick API v2 a través de Google Apps Script.
 */
export const quoteShipping = async ({ destinationDaneCode, cart, contentValue, codValue = 0 }) => {
    const pkg = estimatePackageFromCart(cart);

    const res = await postToAppsScript({
        action: 'quote_shipping',
        origin_dane_code: ORIGIN_CITY.daneCode,
        destination_dane_code: destinationDaneCode,
        packages: [pkg],
        contentValue: Math.max(10000, Math.round(Number(contentValue) || 10000)),
        codValue: Math.round(Number(codValue) || 0),
        description: 'Cartas coleccionables y productos TCG - Colombian Games'
    });

    if (res.status !== 'success') {
        throw new Error(res.message || 'No se pudieron obtener tarifas de envío.');
    }

    const rates = Array.isArray(res.rates) ? res.rates : [];
    // Ordenar de menor a mayor precio
    return rates
        .map((r) => ({
            idRate: r.idRate,
            carrier: r.carrier || 'Transportadora',
            product: r.product || 'Estándar',
            deliveryDays: r.deliveryDays ?? '2-5',
            total: Math.round(Number(r.total) || 0),
            deliveryType: r.deliveryType || 'Domicilio'
        }))
        .sort((a, b) => a.total - b.total);
};

/**
 * Guarda una orden en la pestaña "Pedidos" de Google Sheets para seguimiento y emisión de guía.
 */
export const saveOrder = async (orderData) => {
    const res = await postToAppsScript({
        action: 'save_order',
        order: orderData
    });

    if (res.status !== 'success') {
        throw new Error(res.message || 'No se pudo registrar el pedido.');
    }

    return res;
};

/**
 * Obtiene la lista de pedidos (solo admin).
 */
export const getOrders = async (password) => {
    const res = await postToAppsScript({
        action: 'get_orders',
        password
    });

    if (res.status !== 'success') {
        throw new Error(res.message || 'No se pudieron cargar los pedidos.');
    }

    return Array.isArray(res.orders) ? res.orders : [];
};

/**
 * Genera la guía oficial (o sandbox) en Envíoclick para una orden guardada (solo admin).
 */
export const createShipment = async ({ password, orderId, requestPickup = true, pickupDate }) => {
    const res = await postToAppsScript({
        action: 'create_shipment',
        password,
        orderId,
        requestPickup,
        pickupDate
    });

    if (res.status !== 'success') {
        throw new Error(res.message || 'No se pudo generar la guía en Envíoclick.');
    }

    return res;
};

/**
 * Consulta el estado de rastreo de una guía en Envíoclick (solo admin).
 */
export const trackShipment = async ({ password, trackingCode }) => {
    const res = await postToAppsScript({
        action: 'track_shipment',
        password,
        trackingCode
    });

    if (res.status !== 'success') {
        throw new Error(res.message || 'No se pudo consultar el rastreo.');
    }

    return res.tracking;
};

/**
 * Actualiza manualmente el estado de un pedido en Google Sheets (solo admin).
 */
export const updateOrderStatus = async ({ password, orderId, paymentStatus }) => {
    const res = await postToAppsScript({
        action: 'update_order_status',
        password,
        orderId,
        paymentStatus
    });

    if (res.status !== 'success') {
        throw new Error(res.message || 'No se pudo actualizar el estado del pedido.');
    }

    return res;
};
