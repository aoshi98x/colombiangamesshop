// Código completo para Google Apps Script
// ⚠️ NUNCA subas tus claves reales a GitHub; colócalas solo dentro de tu editor de Google Apps Script.
const ADMIN_PASSWORD = "TU_CONTRASEÑA_ADMIN"; // 👈 Reemplaza en Apps Script
const MP_ACCESS_TOKEN = "TU_MERCADOPAGO_ACCESS_TOKEN"; // 👈 Reemplaza en Apps Script
const STORE_URL = "https://colombiangames.click/";

const ENVIOCLICK_BASE_URL = "https://api.envioclickpro.com.co/api/v2";
const ENVIOCLICK_API_KEY = "TU_ENVIOCLICK_API_KEY"; // 👈 Reemplaza en Apps Script
const ENVIOCLICK_USER_AGENT = "EcUserAgent-2/6957";
const ENVIOCLICK_SANDBOX = true; // Cambia a false cuando vayas a generar guías reales

// Datos del remitente (Colombian Games Shop)
const ORIGIN_ADDRESS = {
  name: "Colombian Games Shop",
  company: "Colombian Games Shop",
  email: "capibaracustomerservice@gmail.com",
  phone: "3502334146",
  street: "Carrera 107D",
  number: "# 65B-22",
  suburb: "Las Mercedes",
  reference: "Tienda / Bodega",
  zipCode: "111041",
  daneCode: "11001000" // Bogotá D.C.
};

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.tryLock(10000);

  try {
    const data = JSON.parse(e.postData.contents);

    // 1. Acciones públicas y privadas de Envíoclick (quote_shipping y save_order van primero)
    const envioRes = handleEnvioClickActions(data, ADMIN_PASSWORD);
    if (envioRes) return envioRes;

    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
    const rows = sheet.getDataRange().getValues();

    // =========================================================
    // 2. CREAR PREFERENCIA DE PAGO (VALIDANDO CONTRA EL GOOGLE SHEET)
    // =========================================================
    if (data.action === "create_preference") {
      const cartItems = data.items || [];
      const verifiedItems = [];

      // Mapear filas de la hoja para búsqueda rápida por ID
      const sheetProducts = {};
      for (let i = 1; i < rows.length; i++) {
        const row = rows[i];
        const prodId = Number(row[0]);
        if (!isNaN(prodId)) {
          sheetProducts[prodId] = {
            id: prodId,
            name: row[1],
            tcg: row[2],
            condition: row[5],
            price: Number(row[6]),
            stock: Number(row[7]),
            images: String(row[8] || "")
          };
        }
      }

      // Validar cada ítem del carrito del cliente contra la hoja de Google
      for (let i = 0; i < cartItems.length; i++) {
        const cartItem = cartItems[i];
        if (String(cartItem.id).indexOf("shipping-") === 0) continue;

        const officialProduct = sheetProducts[Number(cartItem.id)];

        if (!officialProduct) {
          throw new Error("El producto con ID " + cartItem.id + " ya no existe en el inventario.");
        }

        if (officialProduct.stock <= 0) {
          throw new Error(`El producto "${officialProduct.name}" se encuentra agotado.`);
        }

        const firstImage = officialProduct.images.split(",")[0].trim();
        const pictureUrl = firstImage.startsWith("http") ? firstImage : "";

        verifiedItems.push({
          id: String(officialProduct.id),
          title: officialProduct.name,
          description: `${officialProduct.tcg} - ${officialProduct.condition || 'NM'}`,
          picture_url: pictureUrl,
          quantity: Number(cartItem.quantity),
          currency_id: "COP",
          unit_price: officialProduct.price // 🔒 PRECIO OFICIAL INMUTABLE DE LA HOJA
        });
      }

      // Agregar costo de envío Envíoclick si el cliente seleccionó una tarifa
      if (data.shipping && Number(data.shipping.total) > 0) {
        verifiedItems.push({
          id: "shipping-" + (data.shipping.idRate || "envioclick"),
          title: `Envío Envíoclick (${data.shipping.carrier || "Transportadora"} - ${data.shipping.product || "Estándar"})`,
          description: "Servicio de envío a domicilio",
          quantity: 1,
          currency_id: "COP",
          unit_price: Math.round(Number(data.shipping.total))
        });
      }

      const preferencePayload = {
        items: verifiedItems,
        external_reference: data.orderId || undefined,
        back_urls: {
          success: STORE_URL + "#/?status=approved",
          failure: STORE_URL + "#/?status=failure",
          pending: STORE_URL + "#/?status=pending"
        },
        auto_return: "approved",
        statement_descriptor: "COLOMBIAN GAMES SHOP"
      };

      const mpResponse = UrlFetchApp.fetch("https://api.mercadopago.com/checkout/preferences", {
        method: "post",
        contentType: "application/json",
        headers: {
          "Authorization": "Bearer " + MP_ACCESS_TOKEN
        },
        payload: JSON.stringify(preferencePayload),
        muteHttpExceptions: true
      });

      const mpResult = JSON.parse(mpResponse.getContentText());

      if (mpResult.init_point) {
        return createResponse({
          status: "success",
          init_point: mpResult.init_point,
          sandbox_init_point: mpResult.sandbox_init_point
        });
      } else {
        return createResponse({
          status: "error",
          message: "Error de Mercado Pago: " + JSON.stringify(mpResult)
        });
      }
    }

    // =========================================================
    // 3. ACCIONES PROTEGIDAS DE ADMINISTRADOR
    // =========================================================
    if (data.password !== ADMIN_PASSWORD) {
      return createResponse({ status: "error", message: "Contraseña incorrecta" });
    }

    if (data.action === "add") {
      const p = data.product;
      let maxId = 0;
      for (let i = 1; i < rows.length; i++) {
        const currentId = Number(rows[i][0]);
        if (!isNaN(currentId) && currentId > maxId) maxId = currentId;
      }
      const newId = maxId + 1;

      sheet.appendRow([
        newId, p.name, p.tcg, p.expansion, p.rarity,
        p.condition, Number(p.price), Number(p.stock), p.images, p.description
      ]);

      return createResponse({ status: "success", message: "Producto agregado", id: newId });
    }

    if (data.action === "update") {
      const p = data.product;
      for (let i = 1; i < rows.length; i++) {
        if (Number(rows[i][0]) === Number(p.id)) {
          const rowIndex = i + 1;
          sheet.getRange(rowIndex, 2, 1, 9).setValues([[
            p.name, p.tcg, p.expansion, p.rarity, p.condition,
            Number(p.price), Number(p.stock), p.images, p.description
          ]]);
          return createResponse({ status: "success", message: "Producto actualizado" });
        }
      }
      return createResponse({ status: "error", message: "Producto no encontrado" });
    }

    if (data.action === "delete") {
      for (let i = 1; i < rows.length; i++) {
        if (Number(rows[i][0]) === Number(data.id)) {
          sheet.deleteRow(i + 1);
          return createResponse({ status: "success", message: "Producto eliminado" });
        }
      }
      return createResponse({ status: "error", message: "Producto no encontrado" });
    }

    return createResponse({ status: "error", message: "Acción no válida" });

  } catch (error) {
    return createResponse({ status: "error", message: error.toString() });
  } finally {
    lock.releaseLock();
  }
}

function createResponse(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}
function handleEnvioClickActions(data, ADMIN_PASSWORD) {
  // 1. Cotizar envío (público desde el carrito, no requiere contraseña admin)
  if (data.action === "quote_shipping") {
    return quoteEnvioClick(data);
  }

  // 2. Guardar pedido en la hoja "Pedidos" (público al confirmar compra)
  if (data.action === "save_order") {
    return saveOrderToSheet(data.order);
  }

  // --- A partir de aquí, todas las acciones requieren contraseña de administrador ---
  if (data.password !== ADMIN_PASSWORD) {
    return jsonResponse({ status: "error", message: "Contraseña incorrecta" });
  }

  if (data.action === "login") {
    return jsonResponse({ status: "success" });
  }

  if (data.action === "get_orders") {
    return getOrdersFromSheet();
  }

  if (data.action === "update_order_status") {
    return updateOrderStatusInSheet(data.orderId, data.paymentStatus);
  }

  if (data.action === "create_shipment") {
    return createEnvioClickShipment(data);
  }

  if (data.action === "track_shipment") {
    return trackEnvioClickShipment(data.trackingCode);
  }

  return null; // Deja continuar hacia add / update / delete si no coincide
}

function envioClickHeaders() {
  return {
    "Authorization": ENVIOCLICK_API_KEY,
    "Content-Type": "application/json",
    "User-Agent": ENVIOCLICK_USER_AGENT
  };
}

function quoteEnvioClick(data) {
  try {
    const payload = {
      origin_dane_code: data.origin_dane_code || ORIGIN_ADDRESS.daneCode,
      destination_dane_code: data.destination_dane_code,
      packages: data.packages,
      contentValue: data.contentValue,
      codValue: data.codValue || 0,
      description: data.description || "Productos TCG"
    };

    const res = UrlFetchApp.fetch(ENVIOCLICK_BASE_URL + "/quotation", {
      method: "post",
      contentType: "application/json",
      headers: envioClickHeaders(),
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });

    const rawText = res.getContentText();
    const json = safeParse(rawText, null);
    const code = res.getResponseCode();

    if (code >= 200 && code < 300 && json && json.data && json.data.rates) {
      return jsonResponse({ status: "success", rates: json.data.rates });
    }

    const msg =
      (json && json.status_messages && (json.status_messages[0]?.error || json.status_messages[0])) ||
      (json && json.message) ||
      `HTTP ${code}: ${rawText.slice(0, 180)}`;

    return jsonResponse({
      status: "error",
      message: typeof msg === "string" ? msg : JSON.stringify(msg)
    });
  } catch (err) {
    return jsonResponse({ status: "error", message: err.toString() });
  }
}

function getOrCreateOrdersSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName("Pedidos");
  if (!sheet) {
    sheet = ss.insertSheet("Pedidos");
    sheet.appendRow([
      "orderId",
      "createdAt",
      "paymentMethod",
      "paymentStatus",
      "customerJson",
      "itemsJson",
      "packageJson",
      "shippingJson",
      "subtotal",
      "shippingCost",
      "total",
      "trackingNumber",
      "labelUrl"
    ]);
  }
  return sheet;
}

function saveOrderToSheet(order) {
  try {
    const sheet = getOrCreateOrdersSheet();
    sheet.appendRow([
      order.orderId,
      order.createdAt,
      order.paymentMethod,
      order.paymentStatus,
      JSON.stringify(order.customer || {}),
      JSON.stringify(order.items || []),
      JSON.stringify(order.package || {}),
      JSON.stringify(order.shipping || null),
      order.subtotal || 0,
      order.shippingCost || 0,
      order.total || 0,
      "", // trackingNumber
      ""  // labelUrl
    ]);
    return jsonResponse({ status: "success", orderId: order.orderId });
  } catch (err) {
    return jsonResponse({ status: "error", message: err.toString() });
  }
}

function getOrdersFromSheet() {
  try {
    const sheet = getOrCreateOrdersSheet();
    const rows = sheet.getDataRange().getValues();
    if (rows.length <= 1) return jsonResponse({ status: "success", orders: [] });

    const orders = [];
    for (let i = rows.length - 1; i >= 1; i--) {
      const r = rows[i];
      if (!r[0]) continue;
      orders.push({
        orderId: String(r[0]),
        createdAt: r[1],
        paymentMethod: r[2],
        paymentStatus: r[3],
        customer: safeParse(r[4], {}),
        items: safeParse(r[5], []),
        package: safeParse(r[6], {}),
        shipping: safeParse(r[7], null),
        subtotal: Number(r[8]) || 0,
        shippingCost: Number(r[9]) || 0,
        total: Number(r[10]) || 0,
        trackingNumber: r[11] ? String(r[11]) : "",
        labelUrl: r[12] ? String(r[12]) : ""
      });
    }
    return jsonResponse({ status: "success", orders: orders });
  } catch (err) {
    return jsonResponse({ status: "error", message: err.toString() });
  }
}

function updateOrderStatusInSheet(orderId, paymentStatus) {
  const sheet = getOrCreateOrdersSheet();
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === String(orderId)) {
      sheet.getRange(i + 1, 4).setValue(paymentStatus);
      return jsonResponse({ status: "success" });
    }
  }
  return jsonResponse({ status: "error", message: "Pedido no encontrado" });
}

function createEnvioClickShipment(data) {
  try {
    const sheet = getOrCreateOrdersSheet();
    const rows = sheet.getDataRange().getValues();
    let targetRow = -1;
    let order = null;

    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]) === String(data.orderId)) {
        targetRow = i + 1;
        order = {
          orderId: String(rows[i][0]),
          customer: safeParse(rows[i][4], {}),
          items: safeParse(rows[i][5], []),
          package: safeParse(rows[i][6], { weight: 1, length: 18, width: 14, height: 5 }),
          shipping: safeParse(rows[i][7], null),
          subtotal: Number(rows[i][8]) || 0
        };
        break;
      }
    }

    if (!order || !order.shipping || !order.shipping.idRate) {
      return jsonResponse({ status: "error", message: "Pedido o tarifa idRate no encontrada" });
    }

    const endpoint = ENVIOCLICK_SANDBOX ? "/shipment_sandbox" : "/shipment";
    const pickupDate = data.pickupDate || Utilities.formatDate(new Date(Date.now() + 86400000), "America/Bogota", "yyyy-MM-dd");

    const payload = {
      idRate: Number(order.shipping.idRate),
      myShipmentReference: order.orderId,
      external_order_id: order.orderId,
      requestPickup: data.requestPickup !== false,
      pickupDate: pickupDate,
      insurance: true,
      origin: ORIGIN_ADDRESS,
      destination: {
        name: order.customer.fullName || "Cliente",
        company: "",
        email: order.customer.email || "",
        phone: order.customer.phone || "3000000000",
        street: order.customer.address || "",
        number: "S/N",
        suburb: order.customer.suburb || "Centro",
        reference: "Entrega domicilio",
        zipCode: order.customer.zipCode || "110111",
        daneCode: order.customer.cityDaneCode || "11001000"
      },
      packages: [
        {
          content: "Cartas coleccionables TCG",
          contentValue: Math.max(10000, order.subtotal),
          weight: Number(order.package.weight) || 1,
          length: Number(order.package.length) || 18,
          height: Number(order.package.height) || 5,
          width: Number(order.package.width) || 14
        }
      ]
    };

    const res = UrlFetchApp.fetch(ENVIOCLICK_BASE_URL + endpoint, {
      method: "post",
      headers: envioClickHeaders(),
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });

    const json = JSON.parse(res.getContentText());
    if (res.getResponseCode() >= 200 && res.getResponseCode() < 300 && json.data) {
      const trackingNumber = json.data.tracker || json.data.trackingCode || json.data.idOrder || "";
      const labelUrl = json.data.url || json.data.label || "";

      sheet.getRange(targetRow, 12).setValue(trackingNumber);
      sheet.getRange(targetRow, 13).setValue(labelUrl);
      sheet.getRange(targetRow, 4).setValue("Despachado");

      return jsonResponse({
        status: "success",
        trackingNumber: trackingNumber,
        labelUrl: labelUrl
      });
    }

    return jsonResponse({
      status: "error",
      message: (json.status_messages && json.status_messages[0]) || json.message || "Error generando guía en Envíoclick"
    });
  } catch (err) {
    return jsonResponse({ status: "error", message: err.toString() });
  }
}

function trackEnvioClickShipment(trackingCode) {
  try {
    const res = UrlFetchApp.fetch(ENVIOCLICK_BASE_URL + "/track", {
      method: "post",
      headers: envioClickHeaders(),
      payload: JSON.stringify({ trackingCode: trackingCode }),
      muteHttpExceptions: true
    });
    const json = JSON.parse(res.getContentText());
    if (res.getResponseCode() >= 200 && res.getResponseCode() < 300) {
      return jsonResponse({ status: "success", tracking: json.data || json });
    }
    return jsonResponse({ status: "error", message: json.message || "Error consultando rastreo" });
  } catch (err) {
    return jsonResponse({ status: "error", message: err.toString() });
  }
}

function safeParse(str, fallback) {
  try {
    return str ? JSON.parse(str) : fallback;
  } catch (e) {
    return fallback;
  }
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}