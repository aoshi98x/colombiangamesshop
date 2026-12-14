// src/components/CartDrawer.jsx
import { useState, useEffect, useMemo } from 'react';
import {
    X,
    Trash2,
    Plus,
    Minus,
    ShoppingBag,
    ArrowRight,
    Loader2,
    MessageCircle,
    CreditCard,
    Truck,
    MapPin,
    PackageCheck,
    AlertCircle,
    RefreshCw
} from 'lucide-react';
import { useCart } from '../context/CartContext';
import { formatCOP, FALLBACK_IMAGE } from '../hooks/useProducts';
import { createMercadoPagoPreference } from '../services/mercadoPago';
import { quoteShipping, saveOrder, estimatePackageFromCart } from '../services/envioClick';
import { COLOMBIAN_CITIES } from '../data/colombianCities';

const WHATSAPP_PHONE = "573000000000"; // 👈 Reemplaza con tu número de WhatsApp de ventas (con código de país 57)

export const CartDrawer = () => {
    const { cart, isCartOpen, setIsCartOpen, removeFromCart, updateQuantity, totalPrice, clearCart } = useCart();
    const [paymentType, setPaymentType] = useState('mercadopago'); // 'mercadopago' o 'contraentrega'
    const [isProcessing, setIsProcessing] = useState(false);

    // Datos del cliente y envío
    const [formData, setFormData] = useState({
        fullName: '',
        phone: '',
        documentId: '',
        email: '',
        cityDaneCode: '',
        address: '',
        suburb: ''
    });

    // Estados de cotización Envíoclick
    const [shippingRates, setShippingRates] = useState([]);
    const [selectedRate, setSelectedRate] = useState(null);
    const [quotingShipping, setQuotingShipping] = useState(false);
    const [quoteError, setQuoteError] = useState(null);

    const selectedCity = useMemo(
        () => COLOMBIAN_CITIES.find((c) => c.daneCode === formData.cityDaneCode) || null,
        [formData.cityDaneCode]
    );

    const shippingCost = selectedRate ? Number(selectedRate.total) || 0 : 0;
    const grandTotal = totalPrice + shippingCost;

    // Limpiar o recotizar cuando cambia el carrito, ciudad o método de pago
    useEffect(() => {
        if (!isCartOpen || cart.length === 0 || !formData.cityDaneCode) {
            setShippingRates([]);
            setSelectedRate(null);
            setQuoteError(null);
            return;
        }

        let cancelled = false;
        const fetchRates = async () => {
            setQuotingShipping(true);
            setQuoteError(null);
            try {
                const rates = await quoteShipping({
                    destinationDaneCode: formData.cityDaneCode,
                    cart,
                    contentValue: totalPrice,
                    codValue: paymentType === 'contraentrega' ? totalPrice : 0
                });
                if (cancelled) return;
                setShippingRates(rates);
                setSelectedRate(rates.length > 0 ? rates[0] : null);
                if (rates.length === 0) {
                    setQuoteError('No hay transportadoras disponibles para esta ruta.');
                }
            } catch (err) {
                if (!cancelled) {
                    setShippingRates([]);
                    setSelectedRate(null);
                    setQuoteError(err.message || 'No se pudo cotizar el envío automáticamente.');
                }
            } finally {
                if (!cancelled) setQuotingShipping(false);
            }
        };

        fetchRates();
        return () => { cancelled = true; };
    }, [formData.cityDaneCode, paymentType, totalPrice, isCartOpen, cart.length]); // eslint-disable-line react-hooks/exhaustive-deps

    if (!isCartOpen) return null;

    const handleInputChange = (e) => {
        setFormData({ ...formData, [e.target.name]: e.target.value });
    };

    const handleManualRequote = async () => {
        if (!formData.cityDaneCode || cart.length === 0) return;
        setQuotingShipping(true);
        setQuoteError(null);
        try {
            const rates = await quoteShipping({
                destinationDaneCode: formData.cityDaneCode,
                cart,
                contentValue: totalPrice,
                codValue: paymentType === 'contraentrega' ? totalPrice : 0
            });
            setShippingRates(rates);
            setSelectedRate(rates.length > 0 ? rates[0] : null);
        } catch (err) {
            setQuoteError(err.message || 'Error al recotizar.');
        } finally {
            setQuotingShipping(false);
        }
    };

    const handleCheckout = async (e) => {
        e.preventDefault();
        if (cart.length === 0 || isProcessing) return;

        if (!formData.fullName.trim() || !formData.phone.trim() || !formData.documentId.trim() || !formData.email.trim() || !formData.cityDaneCode || !formData.address.trim()) {
            alert("Por favor completa todos los datos obligatorios de envío y contacto.");
            return;
        }

        const orderId = `CG-${Date.now()}`;
        const pkg = estimatePackageFromCart(cart);

        const orderPayload = {
            orderId,
            createdAt: new Date().toISOString(),
            paymentMethod: paymentType,
            paymentStatus: paymentType === 'contraentrega' ? 'Contraentrega' : 'Pendiente Pago',
            customer: {
                ...formData,
                cityName: selectedCity?.name || '',
                department: selectedCity?.department || '',
                zipCode: selectedCity?.zipCode || '110111'
            },
            items: cart.map((item) => ({
                id: item.id,
                name: item.name,
                tcg: item.tcg,
                condition: item.condition || 'NM',
                price: item.price,
                quantity: item.quantity
            })),
            package: pkg,
            shipping: selectedRate ? {
                idRate: selectedRate.idRate,
                carrier: selectedRate.carrier,
                product: selectedRate.product,
                deliveryDays: selectedRate.deliveryDays,
                total: selectedRate.total
            } : null,
            subtotal: totalPrice,
            shippingCost,
            total: grandTotal
        };

        if (paymentType === 'mercadopago') {
            setIsProcessing(true);
            try {
                // Guardar el pedido en Google Sheets (si está configurado) antes de ir a Mercado Pago
                try {
                    await saveOrder(orderPayload);
                } catch (orderErr) {
                    console.warn("Aviso al registrar orden previa:", orderErr);
                }

                await createMercadoPagoPreference(
                    cart,
                    selectedRate,
                    orderPayload.customer,
                    orderId
                );
            } catch (error) {
                console.error("Error en Checkout:", error);
                alert("Hubo un problema al conectar con Mercado Pago. Inténtalo de nuevo.");
                setIsProcessing(false);
            }
        } else {
            // Flujo Contraentrega -> Guardar orden + WhatsApp
            setIsProcessing(true);
            try {
                try {
                    await saveOrder(orderPayload);
                } catch (orderErr) {
                    console.warn("Aviso al registrar orden contraentrega:", orderErr);
                }

                const siteUrl = window.location.origin + window.location.pathname;

                const itemsText = cart.map((item, index) => {
                    const productLink = `${siteUrl}#/producto/${item.id}`;
                    return `${index + 1}. *${item.name}* (${item.tcg} - ${item.condition || 'NM'})\n   Cantidad: ${item.quantity} | Precio: ${formatCOP(item.price * item.quantity)}\n   🔗 Ver producto: ${productLink}`;
                }).join('\n\n');

                const shippingText = selectedRate
                    ? `🚚 *Envío (${selectedRate.carrier} - ${selectedRate.product}):* ${formatCOP(selectedRate.total)} (Ref. Tarifa #${selectedRate.idRate})\n`
                    : `🚚 *Envío:* Por coordinar con asesor\n`;

                const message = encodeURIComponent(
                    `🛒 *NUEVO PEDIDO #${orderId} - CONTRAENTREGA*\n\n` +
                    `👤 *Cliente:* ${formData.fullName}\n` +
                    `📱 *Teléfono:* ${formData.phone}\n` +
                    `🆔 *Cédula/ID:* ${formData.documentId}\n` +
                    `🏙️ *Ciudad:* ${selectedCity ? `${selectedCity.name} (${selectedCity.department})` : ''}\n` +
                    `📍 *Dirección:* ${formData.address}${formData.suburb ? ` - Barrio ${formData.suburb}` : ''}\n` +
                    `📧 *Correo:* ${formData.email}\n\n` +
                    `📦 *PRODUCTOS:* \n${itemsText}\n\n` +
                    `💵 *Subtotal:* ${formatCOP(totalPrice)}\n` +
                    shippingText +
                    `💰 *TOTAL A PAGAR:* ${formatCOP(grandTotal)}\n\n` +
                    `_Aviso de datos: Autorizo el uso de mis datos exclusivamente para almacenamiento como cliente, compartir promociones y procesar la compra._`
                );

                window.open(`https://wa.me/${WHATSAPP_PHONE}?text=${message}`, '_blank');
                clearCart();
                setIsCartOpen(false);
            } finally {
                setIsProcessing(false);
            }
        }
    };

    return (
        <div className="fixed inset-0 z-50 overflow-hidden">
            <div
                className="absolute inset-0 bg-slate-900/50 backdrop-blur-xs transition-opacity"
                onClick={() => !isProcessing && setIsCartOpen(false)}
            />

            <div className="absolute inset-y-0 right-0 max-w-full flex pl-10">
                <div className="w-screen max-w-md bg-white shadow-2xl flex flex-col">

                    {/* Cabecera */}
                    <div className="p-5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
                        <div className="flex items-center gap-2.5">
                            <ShoppingBag className="w-5 h-5 text-cg-blue" />
                            <h2 className="text-lg font-bold text-slate-800">Tu Carrito de Compras</h2>
                        </div>
                        <button
                            onClick={() => setIsCartOpen(false)}
                            disabled={isProcessing}
                            className="text-slate-500 hover:text-slate-800 p-1.5 rounded-lg hover:bg-slate-200/70 transition-colors cursor-pointer"
                        >
                            <X className="w-5 h-5" />
                        </button>
                    </div>

                    {/* Lista de Productos y Formulario */}
                    <div className="flex-1 overflow-y-auto p-5 space-y-4">
                        {cart.length === 0 ? (
                            <div className="text-center py-16">
                                <ShoppingBag className="w-14 h-14 text-slate-300 mx-auto mb-3" />
                                <p className="text-slate-600 font-medium">Tu carrito está vacío</p>
                                <p className="text-slate-400 text-xs mt-1">¡Explora nuestras cartas y productos TCG!</p>
                            </div>
                        ) : (
                            <>
                                <div className="space-y-3">
                                    {cart.map((item) => (
                                        <div key={item.id} className="flex gap-3.5 bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
                                            <img
                                                src={item.image || FALLBACK_IMAGE}
                                                alt={item.name}
                                                onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = FALLBACK_IMAGE; }}
                                                className="w-16 h-20 object-contain rounded bg-slate-50 p-1 border border-slate-100"
                                            />
                                            <div className="flex-1 min-w-0">
                                                <span className="text-[11px] font-bold uppercase text-cg-blue block">
                                                    {item.tcg} {item.condition ? `• ${item.condition}` : ''}
                                                </span>
                                                <h4 className="text-slate-800 font-semibold text-sm truncate" title={item.name}>
                                                    {item.name}
                                                </h4>
                                                <span className="text-slate-900 font-bold text-sm block mt-0.5">
                                                    {formatCOP(item.price)}
                                                </span>

                                                <div className="flex items-center justify-between mt-2.5">
                                                    <div className="flex items-center gap-2 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
                                                        <button
                                                            onClick={() => updateQuantity(item.id, item.quantity - 1)}
                                                            disabled={isProcessing}
                                                            className="text-slate-600 hover:text-slate-900 cursor-pointer"
                                                        >
                                                            <Minus className="w-3.5 h-3.5" />
                                                        </button>
                                                        <span className="text-slate-800 text-xs font-bold px-1.5">{item.quantity}</span>
                                                        <button
                                                            onClick={() => updateQuantity(item.id, item.quantity + 1)}
                                                            disabled={isProcessing || item.quantity >= item.stock}
                                                            className={`${item.quantity >= item.stock ? 'text-slate-300 cursor-not-allowed' : 'text-slate-600 hover:text-slate-900 cursor-pointer'}`}
                                                        >
                                                            <Plus className="w-3.5 h-3.5" />
                                                        </button>
                                                    </div>

                                                    <button
                                                        onClick={() => removeFromCart(item.id)}
                                                        disabled={isProcessing}
                                                        className="text-rose-500 hover:text-rose-600 p-1 cursor-pointer"
                                                    >
                                                        <Trash2 className="w-4 h-4" />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>

                                {/* Selector de Método de Pago */}
                                <div className="pt-2 border-t border-slate-200">
                                    <label className="block text-xs font-bold uppercase text-slate-700 mb-2.5">Método de Pago</label>
                                    <div className="grid grid-cols-2 gap-3">
                                        <button
                                            type="button"
                                            onClick={() => setPaymentType('mercadopago')}
                                            className={`flex flex-col items-center justify-center p-3 rounded-xl border-2 transition-all cursor-pointer ${paymentType === 'mercadopago' ? 'border-cg-blue bg-sky-50/50 text-cg-blue' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                                                }`}
                                        >
                                            <CreditCard className="w-5 h-5 mb-1" />
                                            <span className="text-xs font-bold">Pago Web (Mercado Pago)</span>
                                        </button>

                                        <button
                                            type="button"
                                            onClick={() => setPaymentType('contraentrega')}
                                            className={`flex flex-col items-center justify-center p-3 rounded-xl border-2 transition-all cursor-pointer ${paymentType === 'contraentrega' ? 'border-emerald-600 bg-emerald-50/50 text-emerald-700' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                                                }`}
                                        >
                                            <Truck className="w-5 h-5 mb-1" />
                                            <span className="text-xs font-bold">Pago Contraentrega</span>
                                        </button>
                                    </div>
                                </div>

                                {/* Datos de Envío y Cotizador Envíoclick (para ambos métodos) */}
                                <form id="checkout-form" onSubmit={handleCheckout} className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
                                    <div className="flex items-center justify-between">
                                        <h3 className="text-xs font-bold text-slate-700 uppercase flex items-center gap-1.5">
                                            <MapPin className="w-3.5 h-3.5 text-cg-blue" />
                                            Datos de Envío y Contacto
                                        </h3>
                                    </div>

                                    <div>
                                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Nombre y Apellido *</label>
                                        <input
                                            type="text" required name="fullName" value={formData.fullName} onChange={handleInputChange}
                                            placeholder="Ej: Carlos Pérez" className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-cg-blue"
                                        />
                                    </div>

                                    <div className="grid grid-cols-2 gap-2">
                                        <div>
                                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Teléfono / Celular *</label>
                                            <input
                                                type="tel" required name="phone" value={formData.phone} onChange={handleInputChange}
                                                placeholder="3001234567" className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-cg-blue"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Cédula / NIT *</label>
                                            <input
                                                type="text" required name="documentId" value={formData.documentId} onChange={handleInputChange}
                                                placeholder="Número de ID" className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-cg-blue"
                                            />
                                        </div>
                                    </div>

                                    <div>
                                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Correo Electrónico *</label>
                                        <input
                                            type="email" required name="email" value={formData.email} onChange={handleInputChange}
                                            placeholder="correo@ejemplo.com" className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-cg-blue"
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Ciudad / Municipio de Destino *</label>
                                        <select
                                            required
                                            name="cityDaneCode"
                                            value={formData.cityDaneCode}
                                            onChange={handleInputChange}
                                            className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-cg-blue cursor-pointer"
                                        >
                                            <option value="">Selecciona tu ciudad para cotizar envío...</option>
                                            {COLOMBIAN_CITIES.map((city) => (
                                                <option key={city.daneCode} value={city.daneCode}>
                                                    {city.name} ({city.department})
                                                </option>
                                            ))}
                                        </select>
                                    </div>

                                    <div className="grid grid-cols-3 gap-2">
                                        <div className="col-span-2">
                                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Dirección de Entrega *</label>
                                            <input
                                                type="text" required name="address" value={formData.address} onChange={handleInputChange}
                                                placeholder="Calle 123 # 45-67 Apto 201" className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-cg-blue"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Barrio</label>
                                            <input
                                                type="text" name="suburb" value={formData.suburb} onChange={handleInputChange}
                                                placeholder="Ej: Chapinero" className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-cg-blue"
                                            />
                                        </div>
                                    </div>

                                    {/* Cotizador Envíoclick */}
                                    {formData.cityDaneCode && (
                                        <div className="pt-2 border-t border-slate-200 space-y-2">
                                            <div className="flex items-center justify-between">
                                                <span className="text-[11px] font-bold uppercase text-slate-700 flex items-center gap-1.5">
                                                    <PackageCheck className="w-3.5 h-3.5 text-cg-blue" />
                                                    Opciones de Envío (Envíoclick)
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={handleManualRequote}
                                                    disabled={quotingShipping}
                                                    className="text-[11px] text-cg-blue hover:underline font-semibold flex items-center gap-1 cursor-pointer"
                                                >
                                                    <RefreshCw className={`w-3 h-3 ${quotingShipping ? 'animate-spin' : ''}`} />
                                                    Recotizar
                                                </button>
                                            </div>

                                            {quotingShipping ? (
                                                <div className="flex items-center gap-2 text-xs text-slate-500 bg-white p-3 rounded-lg border border-slate-200">
                                                    <Loader2 className="w-4 h-4 animate-spin text-cg-blue shrink-0" />
                                                    <span>Consultando tarifas de transportadoras...</span>
                                                </div>
                                            ) : quoteError ? (
                                                <div className="flex items-start gap-2 text-[11px] text-amber-800 bg-amber-50 p-2.5 rounded-lg border border-amber-200">
                                                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                                                    <div>
                                                        <p className="font-semibold">{quoteError}</p>
                                                        <p className="text-amber-700/80 mt-0.5">
                                                            Puedes continuar y coordinaremos el costo de envío contigo tras confirmar tu compra.
                                                        </p>
                                                    </div>
                                                </div>
                                            ) : (
                                                <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                                                    {shippingRates.map((rate) => {
                                                        const isSelected = selectedRate?.idRate === rate.idRate;
                                                        return (
                                                            <button
                                                                key={rate.idRate}
                                                                type="button"
                                                                onClick={() => setSelectedRate(rate)}
                                                                className={`w-full flex items-center justify-between p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                                                                    isSelected
                                                                        ? 'bg-sky-50 border-cg-blue ring-1 ring-cg-blue/30'
                                                                        : 'bg-white border-slate-200 hover:border-slate-300'
                                                                }`}
                                                            >
                                                                <div>
                                                                    <span className="text-xs font-extrabold text-slate-800 block">
                                                                        {rate.carrier}
                                                                    </span>
                                                                    <span className="text-[10px] text-slate-500">
                                                                        {rate.product} • {rate.deliveryDays} {Number(rate.deliveryDays) === 1 ? 'día hábil' : 'días hábiles'}
                                                                    </span>
                                                                </div>
                                                                <span className="text-xs font-black text-cg-blue">
                                                                    {formatCOP(rate.total)}
                                                                </span>
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    <p className="text-[10px] text-slate-500 leading-tight pt-1">
                                        🔒 <strong>Aviso de uso de datos:</strong> Sus datos serán utilizados exclusivamente para almacenamiento como cliente, procesar el envío y compartir promociones.
                                    </p>
                                </form>
                            </>
                        )}
                    </div>

                    {/* Footer / Botón Finalizar */}
                    {cart.length > 0 && (
                        <div className="p-5 border-t border-slate-200 bg-slate-50 space-y-2.5">
                            <div className="flex justify-between items-center text-slate-600 text-xs">
                                <span>Subtotal productos</span>
                                <span className="text-slate-900 font-bold text-sm">{formatCOP(totalPrice)}</span>
                            </div>

                            <div className="flex justify-between items-center text-slate-600 text-xs">
                                <span>
                                    Envío {selectedRate ? `(${selectedRate.carrier})` : ''}
                                </span>
                                <span className="text-slate-900 font-bold text-sm">
                                    {selectedRate ? formatCOP(shippingCost) : 'Por coordinar'}
                                </span>
                            </div>

                            <div className="border-t border-slate-200 pt-2 flex justify-between items-center text-slate-900 font-extrabold text-lg">
                                <span>Total</span>
                                <span className="text-cg-blue">{formatCOP(grandTotal)}</span>
                            </div>

                            {paymentType === 'mercadopago' ? (
                                <button
                                    type="submit"
                                    form="checkout-form"
                                    disabled={isProcessing || quotingShipping}
                                    className="w-full bg-[#009ee3] hover:bg-[#0082be] disabled:bg-sky-300 text-white py-3.5 rounded-lg font-bold flex items-center justify-center gap-2 shadow-md transition-all text-sm cursor-pointer"
                                >
                                    {isProcessing ? (
                                        <>
                                            <Loader2 className="w-4 h-4 animate-spin" />
                                            Conectando con Mercado Pago...
                                        </>
                                    ) : (
                                        <>
                                            Pagar en línea con Mercado Pago
                                            <ArrowRight className="w-4 h-4" />
                                        </>
                                    )}
                                </button>
                            ) : (
                                <button
                                    type="submit"
                                    form="checkout-form"
                                    disabled={isProcessing || quotingShipping}
                                    className="w-full bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-300 text-white py-3.5 rounded-lg font-bold flex items-center justify-center gap-2 shadow-md transition-all text-sm cursor-pointer"
                                >
                                    <MessageCircle className="w-5 h-5" />
                                    Finalizar Contraentrega por WhatsApp
                                </button>
                            )}

                            <button
                                onClick={clearCart}
                                disabled={isProcessing}
                                className="w-full text-center text-xs text-slate-400 hover:text-slate-600 pt-1 cursor-pointer"
                            >
                                Vaciar carrito
                            </button>
                        </div>
                    )}

                </div>
            </div>
        </div>
    );
};