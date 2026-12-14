// src/components/AdminOrdersTab.jsx
import { useState, useEffect, useCallback } from 'react';
import {
    Truck,
    RefreshCw,
    Loader2,
    FileText,
    Search,
    CheckCircle2,
    AlertCircle,
    MapPin,
    ExternalLink,
    PackageCheck
} from 'lucide-react';
import { formatCOP } from '../hooks/useProducts';
import { getOrders, createShipment, trackShipment, updateOrderStatus } from '../services/envioClick';

export const AdminOrdersTab = ({ password, onAuthError }) => {
    const [orders, setOrders] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [busyOrderId, setBusyOrderId] = useState(null);
    const [statusNotice, setStatusNotice] = useState(null);
    const [trackingResult, setTrackingResult] = useState(null);
    const [searchQuery, setSearchQuery] = useState('');

    const loadOrders = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const list = await getOrders(password);
            setOrders(list);
        } catch (err) {
            const msg = err.message || 'No se pudieron cargar los pedidos.';
            if (msg.includes('Contraseña')) {
                onAuthError();
                return;
            }
            setError(msg);
        } finally {
            setLoading(false);
        }
    }, [password, onAuthError]);

    useEffect(() => {
        loadOrders();
    }, [loadOrders]);

    const handleGenerateGuide = async (order) => {
        if (!order.shipping?.idRate) {
            setStatusNotice({
                type: 'error',
                text: `El pedido #${order.orderId} no tiene una tarifa cotizada (idRate) de Envíoclick.`
            });
            return;
        }

        if (!window.confirm(`¿Generar guía en Envíoclick para el pedido #${order.orderId} (${order.customer?.fullName}) con ${order.shipping.carrier}?`)) {
            return;
        }

        setBusyOrderId(order.orderId);
        setStatusNotice(null);

        try {
            const res = await createShipment({
                password,
                orderId: order.orderId,
                requestPickup: true
            });

            setStatusNotice({
                type: 'success',
                text: `✔ Guía generada para #${order.orderId}: ${res.trackingNumber || 'Generada correctamente'}`
            });
            await loadOrders();
        } catch (err) {
            setStatusNotice({
                type: 'error',
                text: err.message || 'Error al generar la guía.'
            });
        } finally {
            setBusyOrderId(null);
        }
    };

    const handleTrack = async (order) => {
        if (!order.trackingNumber) return;
        setBusyOrderId(`track-${order.orderId}`);
        setTrackingResult(null);
        try {
            const info = await trackShipment({
                password,
                trackingCode: order.trackingNumber
            });
            setTrackingResult({
                orderId: order.orderId,
                trackingNumber: order.trackingNumber,
                info
            });
        } catch (err) {
            setStatusNotice({
                type: 'error',
                text: err.message || 'No se pudo consultar el rastreo.'
            });
        } finally {
            setBusyOrderId(null);
        }
    };

    const handlePaymentStatusChange = async (orderId, newStatus) => {
        setBusyOrderId(`status-${orderId}`);
        try {
            await updateOrderStatus({ password, orderId, paymentStatus: newStatus });
            setOrders((prev) =>
                prev.map((o) => (o.orderId === orderId ? { ...o, paymentStatus: newStatus } : o))
            );
            setStatusNotice({ type: 'success', text: `✔ Estado de #${orderId} actualizado a "${newStatus}".` });
        } catch (err) {
            setStatusNotice({ type: 'error', text: err.message || 'Error actualizando estado.' });
        } finally {
            setBusyOrderId(null);
        }
    };

    const filteredOrders = orders.filter((o) => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return true;
        return (
            String(o.orderId || '').toLowerCase().includes(q) ||
            String(o.customer?.fullName || '').toLowerCase().includes(q) ||
            String(o.customer?.cityName || '').toLowerCase().includes(q) ||
            String(o.trackingNumber || '').toLowerCase().includes(q)
        );
    });

    return (
        <div className="space-y-4">
            {/* Barra superior de pedidos */}
            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-md">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                        type="text"
                        placeholder="Buscar por # pedido, cliente, ciudad o guía..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full border border-slate-300 rounded-lg pl-9 pr-3 py-2 text-xs sm:text-sm focus:outline-none focus:border-cg-blue"
                    />
                </div>

                <button
                    type="button"
                    onClick={loadOrders}
                    disabled={loading}
                    className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold px-4 py-2 rounded-lg text-xs flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
                >
                    <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                    Actualizar Pedidos
                </button>
            </div>

            {statusNotice && (
                <div className={`p-4 rounded-xl flex items-center gap-3 text-sm font-medium border ${
                    statusNotice.type === 'success'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-rose-50 text-rose-800 border-rose-200'
                }`}>
                    {statusNotice.type === 'success' ? <CheckCircle2 className="w-5 h-5 shrink-0" /> : <AlertCircle className="w-5 h-5 shrink-0" />}
                    <span>{statusNotice.text}</span>
                </div>
            )}

            {trackingResult && (
                <div className="bg-sky-50 border border-sky-200 rounded-xl p-4 text-xs space-y-1.5">
                    <div className="flex items-center justify-between">
                        <strong className="text-slate-800 text-sm">
                            Rastreo Guía #{trackingResult.trackingNumber} (Pedido #{trackingResult.orderId})
                        </strong>
                        <button
                            onClick={() => setTrackingResult(null)}
                            className="text-slate-500 hover:text-slate-800 font-bold cursor-pointer"
                        >
                            Cerrar
                        </button>
                    </div>
                    <pre className="bg-white p-3 rounded-lg border border-sky-100 overflow-x-auto text-[11px] text-slate-700">
                        {JSON.stringify(trackingResult.info, null, 2)}
                    </pre>
                </div>
            )}

            {loading ? (
                <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-slate-500">
                    <Loader2 className="w-8 h-8 animate-spin text-cg-blue mx-auto mb-2" />
                    <p className="text-sm">Cargando pedidos y guías...</p>
                </div>
            ) : error ? (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-6 text-amber-900 space-y-2">
                    <div className="flex items-center gap-2 font-bold text-sm">
                        <AlertCircle className="w-5 h-5 text-amber-600 shrink-0" />
                        <span>Configuración de Google Apps Script pendiente o error de lectura</span>
                    </div>
                    <p className="text-xs leading-relaxed">
                        Detalle del servidor: <strong>{error}</strong>. Asegúrate de haber desplegado las acciones de <code>Pedidos</code> y <code>Envíoclick</code> incluidas en el archivo de referencia <code>docs/google-apps-script-envioclick.gs</code>.
                    </p>
                </div>
            ) : filteredOrders.length === 0 ? (
                <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-slate-500 text-sm">
                    <Truck className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                    <p className="font-semibold text-slate-700">No hay pedidos registrados todavía</p>
                    <p className="text-xs text-slate-400 mt-1">Los pedidos completados desde el carrito aparecerán aquí para generar su guía en Envíoclick.</p>
                </div>
            ) : (
                <div className="space-y-4">
                    {filteredOrders.map((order) => {
                        const hasGuide = Boolean(order.trackingNumber);
                        const isBusy = busyOrderId === order.orderId || busyOrderId === `track-${order.orderId}`;

                        return (
                            <div key={order.orderId} className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-4">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                                    <div>
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="font-black text-slate-900 text-sm">Pedido #{order.orderId}</span>
                                            <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600 uppercase">
                                                {order.paymentMethod === 'contraentrega' ? 'Contraentrega' : 'Mercado Pago'}
                                            </span>
                                            {hasGuide && (
                                                <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center gap-1">
                                                    <PackageCheck className="w-3 h-3" />
                                                    Guía Generada
                                                </span>
                                            )}
                                        </div>
                                        <span className="text-xs text-slate-400">
                                            {order.createdAt ? new Date(order.createdAt).toLocaleString('es-CO') : ''}
                                        </span>
                                    </div>

                                    <div className="flex items-center gap-2">
                                        <select
                                            value={order.paymentStatus || 'Pendiente Pago'}
                                            disabled={busyOrderId === `status-${order.orderId}`}
                                            onChange={(e) => handlePaymentStatusChange(order.orderId, e.target.value)}
                                            className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold bg-white text-slate-700 cursor-pointer"
                                        >
                                            <option value="Pendiente Pago">Pendiente Pago</option>
                                            <option value="Pagado">Pagado</option>
                                            <option value="Contraentrega">Contraentrega</option>
                                            <option value="Despachado">Despachado</option>
                                            <option value="Cancelado">Cancelado</option>
                                        </select>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                                    {/* Cliente y Dirección */}
                                    <div className="space-y-1">
                                        <span className="font-bold text-slate-400 uppercase text-[10px] block">Destinatario</span>
                                        <p className="font-bold text-slate-800">{order.customer?.fullName}</p>
                                        <p className="text-slate-600">Tel: {order.customer?.phone} • ID: {order.customer?.documentId}</p>
                                        <p className="text-slate-600 flex items-start gap-1">
                                            <MapPin className="w-3.5 h-3.5 text-cg-blue shrink-0 mt-0.5" />
                                            <span>
                                                {order.customer?.address}{order.customer?.suburb ? ` (${order.customer.suburb})` : ''}, {order.customer?.cityName}
                                            </span>
                                        </p>
                                    </div>

                                    {/* Productos */}
                                    <div className="space-y-1">
                                        <span className="font-bold text-slate-400 uppercase text-[10px] block">Productos y Totales</span>
                                        <ul className="space-y-0.5 text-slate-600">
                                            {(order.items || []).map((it, idx) => (
                                                <li key={idx} className="truncate">
                                                    • {it.quantity}x <strong>{it.name}</strong> ({formatCOP(it.price * it.quantity)})
                                                </li>
                                            ))}
                                        </ul>
                                        <p className="pt-1 font-extrabold text-slate-900">
                                            Total: {formatCOP(order.total)} {order.shippingCost > 0 ? `(incl. envío ${formatCOP(order.shippingCost)})` : ''}
                                        </p>
                                    </div>

                                    {/* Envíoclick */}
                                    <div className="space-y-2 bg-slate-50 p-3 rounded-lg border border-slate-100">
                                        <span className="font-bold text-slate-400 uppercase text-[10px] block">Logística Envíoclick</span>
                                        {order.shipping ? (
                                            <div className="text-slate-700">
                                                <p className="font-bold">{order.shipping.carrier} ({order.shipping.product})</p>
                                                <p className="text-[11px] text-slate-500">
                                                    Tarifa #{order.shipping.idRate} • {formatCOP(order.shipping.total)}
                                                </p>
                                            </div>
                                        ) : (
                                            <p className="text-slate-500">Sin cotización automática</p>
                                        )}

                                        {hasGuide ? (
                                            <div className="space-y-2 pt-1">
                                                <p className="text-xs font-bold text-emerald-700">
                                                    Guía: <span className="font-mono">{order.trackingNumber}</span>
                                                </p>
                                                <div className="flex flex-wrap gap-2">
                                                    {order.labelUrl && (
                                                        <a
                                                            href={order.labelUrl}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="inline-flex items-center gap-1 bg-cg-blue hover:bg-cg-blue-dark text-white font-bold px-3 py-1.5 rounded-lg text-[11px]"
                                                        >
                                                            <FileText className="w-3.5 h-3.5" />
                                                            Descargar Guía PDF
                                                            <ExternalLink className="w-3 h-3" />
                                                        </a>
                                                    )}
                                                    <button
                                                        type="button"
                                                        onClick={() => handleTrack(order)}
                                                        disabled={isBusy}
                                                        className="inline-flex items-center gap-1 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold px-3 py-1.5 rounded-lg text-[11px] cursor-pointer"
                                                    >
                                                        {busyOrderId === `track-${order.orderId}` ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Truck className="w-3.5 h-3.5" />}
                                                        Rastrear
                                                    </button>
                                                </div>
                                            </div>
                                        ) : (
                                            <button
                                                type="button"
                                                onClick={() => handleGenerateGuide(order)}
                                                disabled={isBusy || !order.shipping?.idRate}
                                                className="w-full mt-1 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 text-white font-bold py-2 px-3 rounded-lg text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                                            >
                                                {busyOrderId === order.orderId ? (
                                                    <>
                                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                        Generando Guía...
                                                    </>
                                                ) : (
                                                    <>
                                                        <Truck className="w-3.5 h-3.5" />
                                                        Generar Guía Envíoclick
                                                    </>
                                                )}
                                            </button>
                                        )}
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
};
