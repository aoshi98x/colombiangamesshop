import { useState, useMemo, useEffect } from 'react';
import { useProducts, FALLBACK_IMAGE } from '../hooks/useProducts';
import {
    Plus,
    Save,
    Trash2,
    RefreshCw,
    CheckCircle2,
    AlertCircle,
    LogOut,
    PackagePlus,
    Edit3,
    Search,
    Filter,
    ChevronLeft,
    ChevronRight,
    Sparkles,
    X,
    Loader2,
    Truck,
    Layers
} from 'lucide-react';
import { AdminOrdersTab } from '../components/AdminOrdersTab';
import logoImg from '../assets/logo.png';

const APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbzbRTgtBgG6mEURxF44CsSZ3cSas8JY_M5-26lZnkUcIeaLaAHjwq6REpoEFrbBZxc8/exec";
const ADMIN_SESSION_KEY = "cg_admin_session";
const ITEMS_PER_PAGE = 10;

const PRODUCT_PRESETS = [
    {
        id: 'sealed-original',
        label: 'Sellado Original',
        hint: 'Cajas, sobres, tins o decks de fábrica',
        values: {
            condition: 'Sellado',
            rarity: 'Producto Sellado',
            expansion: '',
            description: 'Producto original de fábrica, completamente sellado y garantizado.'
        }
    },
    {
        id: 'sealed-cg',
        label: 'Sellado Colombian Games',
        hint: 'Packs, lotes o productos armados CG',
        values: {
            condition: 'Sellado',
            rarity: 'Edición Colombian Games',
            expansion: 'Colombian Games',
            description: 'Producto sellado y garantizado por Colombian Games Shop.'
        }
    },
    {
        id: 'single',
        label: 'Single (Carta Suelta)',
        hint: 'Carta individual de colección',
        values: {
            condition: 'NM (Near Mint)',
            rarity: '',
            expansion: '',
            description: 'Carta suelta 100% original, enviada con protección.'
        }
    },
    {
        id: 'accessory',
        label: 'Accesorios',
        hint: 'Sleeves, deck boxes, carpetas, playmats',
        values: {
            tcg: 'Accesorios',
            condition: 'Nuevo',
            rarity: 'Accesorio',
            expansion: 'Protección & Gaming',
            description: 'Accesorio nuevo y sellado para proteger y organizar tus cartas y mazos.'
        }
    },
    {
        id: 'promo',
        label: 'Carta Promo',
        hint: 'Cartas promocionales y especiales',
        values: {
            tcg: 'Promo',
            condition: 'NM (Near Mint)',
            rarity: 'Promo',
            expansion: 'Edición Promocional',
            description: 'Carta promocional oficial en excelente estado.'
        }
    }
];

const INITIAL_NEW_PRODUCT = {
    name: '',
    tcg: 'Pokémon',
    expansion: '',
    rarity: '',
    condition: 'NM (Near Mint)',
    price: '',
    stock: '1',
    images: '',
    description: ''
};

export const AdminPanel = () => {
    const { products, loading } = useProducts();

    const [password, setPassword] = useState(() => {
        try {
            const saved = localStorage.getItem(ADMIN_SESSION_KEY);
            if (saved) {
                const parsed = JSON.parse(saved);
                return parsed.password || '';
            }
        } catch {
            return '';
        }
        return '';
    });

    const [rememberMe, setRememberMe] = useState(() => {
        return Boolean(localStorage.getItem(ADMIN_SESSION_KEY));
    });

    const [isAuthenticated, setIsAuthenticated] = useState(false);
    const [verifyingSession, setVerifyingSession] = useState(() => {
        try {
            const saved = localStorage.getItem(ADMIN_SESSION_KEY);
            return Boolean(saved && JSON.parse(saved).password);
        } catch {
            return false;
        }
    });
    const [loggingIn, setLoggingIn] = useState(false);
    const [loginError, setLoginError] = useState(null);

    const [savingId, setSavingId] = useState(null);
    const [statusMsg, setStatusMsg] = useState(null);
    const [localEdits, setLocalEdits] = useState({});
    const [editingDetailId, setEditingDetailId] = useState(null);
    const [activeTab, setActiveTab] = useState('inventory'); // 'inventory' | 'orders'

    // Creación de producto y presets
    const [showNewForm, setShowNewForm] = useState(false);
    const [selectedPreset, setSelectedPreset] = useState(null);
    const [newProduct, setNewProduct] = useState(INITIAL_NEW_PRODUCT);

    // Filtros y paginación
    const [searchTerm, setSearchTerm] = useState('');
    const [filterTcg, setFilterTcg] = useState('Todos');
    const [filterRarity, setFilterRarity] = useState('Todas');
    const [filterCondition, setFilterCondition] = useState('Todas');
    const [filterStock, setFilterStock] = useState('Todos');
    const [currentPage, setCurrentPage] = useState(1);

    const clearSession = () => {
        localStorage.removeItem(ADMIN_SESSION_KEY);
        setIsAuthenticated(false);
        setPassword('');
    };

    const sendToScript = async (payload, overridePassword) => {
        const response = await fetch(APPS_SCRIPT_URL, {
            method: 'POST',
            body: JSON.stringify({ ...payload, password: overridePassword ?? password }),
            headers: {
                'Content-Type': 'text/plain;charset=utf-8',
            },
        });
        return await response.json();
    };

    // Verificar sesión guardada contra el servidor al montar
    useEffect(() => {
        if (!verifyingSession) return;
        let cancelled = false;

        const verifySaved = async () => {
            try {
                const res = await sendToScript({ action: 'login' }, password);
                if (cancelled) return;

                if (res.status === 'success') {
                    setIsAuthenticated(true);
                } else {
                    localStorage.removeItem(ADMIN_SESSION_KEY);
                    setPassword('');
                    setLoginError(res.message || 'La sesión guardada expiró o es inválida.');
                }
            } catch {
                if (!cancelled) {
                    localStorage.removeItem(ADMIN_SESSION_KEY);
                    setLoginError('No se pudo validar la sesión con el servidor.');
                }
            } finally {
                if (!cancelled) setVerifyingSession(false);
            }
        };

        verifySaved();
        return () => { cancelled = true; };
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const handleLogin = async (e) => {
        e.preventDefault();
        const trimmed = password.trim();
        if (!trimmed) return;

        setLoggingIn(true);
        setLoginError(null);

        try {
            const res = await sendToScript({ action: 'login' }, trimmed);
            if (res.status === 'success') {
                if (rememberMe) {
                    localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify({ password: trimmed }));
                } else {
                    localStorage.removeItem(ADMIN_SESSION_KEY);
                }
                setPassword(trimmed);
                setIsAuthenticated(true);
            } else {
                localStorage.removeItem(ADMIN_SESSION_KEY);
                setIsAuthenticated(false);
                setLoginError(res.message || 'Contraseña incorrecta.');
            }
        } catch {
            setLoginError('Error de conexión al validar la contraseña.');
        } finally {
            setLoggingIn(false);
        }
    };

    const applyPreset = (preset) => {
        setSelectedPreset(preset.id);
        setNewProduct((prev) => ({
            ...prev,
            ...preset.values
        }));
    };

    const handleFieldChange = (id, field, value) => {
        setLocalEdits((prev) => ({
            ...prev,
            [id]: {
                ...(prev[id] || products.find((p) => p.id === id)),
                [field]: value,
            },
        }));
    };

    const handleUpdateProduct = async (product) => {
        const edited = localEdits[product.id] || product;
        setSavingId(product.id);
        setStatusMsg(null);

        const payloadProduct = {
            ...edited,
            images: Array.isArray(edited.images) ? edited.images.join(', ') : edited.images
        };

        try {
            const res = await sendToScript({ action: 'update', product: payloadProduct });
            if (res.status === 'success') {
                setStatusMsg({ type: 'success', text: `✔ "${edited.name}" actualizado correctamente.` });
                setEditingDetailId(null);
            } else {
                setStatusMsg({ type: 'error', text: `Error: ${res.message}` });
                if (res.message?.includes('Contraseña')) clearSession();
            }
        } catch {
            setStatusMsg({ type: 'error', text: 'Error de conexión con Google Sheets.' });
        } finally {
            setSavingId(null);
        }
    };

    const handleCreateProduct = async (e) => {
        e.preventDefault();
        setSavingId('new');
        setStatusMsg(null);

        try {
            const res = await sendToScript({ action: 'add', product: newProduct });
            if (res.status === 'success') {
                setStatusMsg({ type: 'success', text: `✔ Producto publicado con éxito.` });
                setNewProduct(INITIAL_NEW_PRODUCT);
                setSelectedPreset(null);
                setShowNewForm(false);
            } else {
                setStatusMsg({ type: 'error', text: `Error: ${res.message}` });
                if (res.message?.includes('Contraseña')) clearSession();
            }
        } catch {
            setStatusMsg({ type: 'error', text: 'No se pudo publicar el producto.' });
        } finally {
            setSavingId(null);
        }
    };

    const handleDeleteProduct = async (id, name) => {
        if (!window.confirm(`¿Seguro que deseas eliminar "${name}"?`)) return;
        setSavingId(id);
        try {
            const res = await sendToScript({ action: 'delete', id });
            if (res.status === 'success') {
                setStatusMsg({ type: 'success', text: `✔ "${name}" eliminado.` });
            } else {
                setStatusMsg({ type: 'error', text: `Error: ${res.message}` });
                if (res.message?.includes('Contraseña')) clearSession();
            }
        } catch {
            setStatusMsg({ type: 'error', text: 'Error al eliminar.' });
        } finally {
            setSavingId(null);
        }
    };

    // Opciones dinámicas de filtros extraídas del inventario
    const filterOptions = useMemo(() => {
        const tcgs = new Set();
        const rarities = new Set();
        const conditions = new Set();

        products.forEach((p) => {
            if (p.tcg?.trim()) tcgs.add(p.tcg.trim());
            if (p.rarity?.trim()) rarities.add(p.rarity.trim());
            if (p.condition?.trim()) conditions.add(p.condition.trim());
        });

        return {
            tcgs: ['Todos', ...Array.from(tcgs).sort()],
            rarities: ['Todas', ...Array.from(rarities).sort()],
            conditions: ['Todas', ...Array.from(conditions).sort()]
        };
    }, [products]);

    // Productos ordenados del más reciente al más antiguo y filtrados
    const filteredProducts = useMemo(() => {
        const ordered = [...products].sort((a, b) => (b.id || 0) - (a.id || 0));
        const query = searchTerm.trim().toLowerCase();

        return ordered.filter((product) => {
            const matchesSearch =
                !query ||
                product.name.toLowerCase().includes(query) ||
                product.expansion.toLowerCase().includes(query) ||
                product.tcg.toLowerCase().includes(query) ||
                String(product.id).includes(query);

            const matchesTcg = filterTcg === 'Todos' || product.tcg.trim() === filterTcg;
            const matchesRarity = filterRarity === 'Todas' || (product.rarity || '').trim() === filterRarity;
            const matchesCondition = filterCondition === 'Todas' || (product.condition || '').trim() === filterCondition;
            const matchesStock =
                filterStock === 'Todos' ||
                (filterStock === 'Disponible' && Number(product.stock) > 0) ||
                (filterStock === 'Agotado' && Number(product.stock) <= 0);

            return matchesSearch && matchesTcg && matchesRarity && matchesCondition && matchesStock;
        });
    }, [products, searchTerm, filterTcg, filterRarity, filterCondition, filterStock]);

    const totalPages = Math.max(1, Math.ceil(filteredProducts.length / ITEMS_PER_PAGE));

    // Reiniciar a página 1 al cambiar filtros
    useEffect(() => {
        setCurrentPage(1);
    }, [searchTerm, filterTcg, filterRarity, filterCondition, filterStock]);

    // Asegurar que la página actual es válida si se eliminan elementos
    useEffect(() => {
        if (currentPage > totalPages) {
            setCurrentPage(totalPages);
        }
    }, [currentPage, totalPages]);

    const paginatedProducts = useMemo(() => {
        const start = (currentPage - 1) * ITEMS_PER_PAGE;
        return filteredProducts.slice(start, start + ITEMS_PER_PAGE);
    }, [filteredProducts, currentPage]);

    const hasActiveFilters =
        searchTerm.trim() !== '' ||
        filterTcg !== 'Todos' ||
        filterRarity !== 'Todas' ||
        filterCondition !== 'Todas' ||
        filterStock !== 'Todos';

    const resetFilters = () => {
        setSearchTerm('');
        setFilterTcg('Todos');
        setFilterRarity('Todas');
        setFilterCondition('Todas');
        setFilterStock('Todos');
        setCurrentPage(1);
    };

    if (verifyingSession) {
        return (
            <div className="max-w-md mx-auto my-20 px-4">
                <div className="bg-white p-8 rounded-2xl border border-slate-200 shadow-lg text-center space-y-4">
                    <img src={logoImg} alt="Colombian Games" className="h-16 w-auto mx-auto object-contain" />
                    <Loader2 className="w-8 h-8 animate-spin text-cg-blue mx-auto" />
                    <p className="text-sm font-semibold text-slate-600">Verificando sesión guardada...</p>
                </div>
            </div>
        );
    }

    if (!isAuthenticated) {
        return (
            <div className="max-w-md mx-auto my-20 px-4">
                <form onSubmit={handleLogin} className="bg-white p-8 rounded-2xl border border-slate-200 shadow-lg space-y-5">
                    <img src={logoImg} alt="Colombian Games" className="h-16 w-auto mx-auto object-contain" />
                    <div className="text-center">
                        <h1 className="text-xl font-black text-slate-800">Acceso Administrador</h1>
                        <p className="text-xs text-slate-500 mt-1">Colombian Games Shop</p>
                    </div>
                    {loginError && (
                        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-start gap-2">
                            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                            <span>{loginError}</span>
                        </div>
                    )}
                    <div>
                        <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">Contraseña Maestra</label>
                        <input
                            type="password" required value={password}
                            onChange={(e) => { setPassword(e.target.value); setLoginError(null); }}
                            placeholder="••••••••••••"
                            disabled={loggingIn}
                            className="w-full border border-slate-300 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:border-cg-blue disabled:bg-slate-50"
                        />
                    </div>
                    <label className="flex items-center gap-2.5 text-xs text-slate-600 cursor-pointer select-none">
                        <input
                            type="checkbox"
                            checked={rememberMe}
                            onChange={(e) => setRememberMe(e.target.checked)}
                            disabled={loggingIn}
                            className="w-4 h-4 rounded border-slate-300 text-cg-blue focus:ring-cg-blue cursor-pointer"
                        />
                        <span>Recordar sesión en este dispositivo</span>
                    </label>
                    <button
                        type="submit"
                        disabled={loggingIn}
                        className="w-full bg-cg-blue hover:bg-cg-blue-dark text-white font-bold py-3 rounded-lg text-sm cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
                    >
                        {loggingIn ? (
                            <>
                                <Loader2 className="w-4 h-4 animate-spin" />
                                Verificando...
                            </>
                        ) : (
                            'Ingresar al Panel'
                        )}
                    </button>
                </form>
            </div>
        );
    }

    const productBeingEdited = products.find(p => p.id === editingDetailId);
    const currentEditValues = productBeingEdited ? (localEdits[editingDetailId] || productBeingEdited) : null;

    return (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-xl border border-slate-200 shadow-2xs mb-6">
                <div>
                    <h1 className="text-2xl font-black text-slate-800">Panel de Administración</h1>
                    <p className="text-xs text-slate-500 mt-0.5">Gestión de inventario, stock e imágenes múltiples</p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                    {activeTab === 'inventory' && (
                        <button
                            onClick={() => { setShowNewForm(!showNewForm); setEditingDetailId(null); }}
                            className="bg-cg-blue hover:bg-cg-blue-dark text-white font-bold px-4 py-2.5 rounded-lg text-xs uppercase flex items-center gap-2 cursor-pointer"
                        >
                            <PackagePlus className="w-4 h-4" />
                            {showNewForm ? 'Cerrar' : 'Nuevo Producto'}
                        </button>
                    )}

                    <button
                        onClick={() => window.location.reload()}
                        className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold px-3.5 py-2.5 rounded-lg text-xs flex items-center gap-1.5 cursor-pointer"
                    >
                        <RefreshCw className="w-4 h-4" />
                        Refrescar
                    </button>

                    <button
                        onClick={clearSession}
                        className="text-rose-600 hover:bg-rose-50 font-semibold px-3 py-2.5 rounded-lg text-xs flex items-center gap-1 cursor-pointer"
                    >
                        <LogOut className="w-4 h-4" />
                        Salir
                    </button>
                </div>
            </div>

            {/* Pestañas del Panel */}
            <div className="flex items-center gap-2 mb-6">
                <button
                    type="button"
                    onClick={() => setActiveTab('inventory')}
                    className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer border ${
                        activeTab === 'inventory'
                            ? 'bg-cg-blue text-white border-cg-blue shadow-xs'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                >
                    <Layers className="w-4 h-4" />
                    Inventario
                </button>
                <button
                    type="button"
                    onClick={() => setActiveTab('orders')}
                    className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer border ${
                        activeTab === 'orders'
                            ? 'bg-cg-blue text-white border-cg-blue shadow-xs'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                >
                    <Truck className="w-4 h-4" />
                    Pedidos y Guías (Envíoclick)
                </button>
            </div>

            {activeTab === 'orders' ? (
                <AdminOrdersTab password={password} onAuthError={clearSession} />
            ) : (
                <>

            {statusMsg && (
                <div className={`p-4 rounded-xl mb-6 flex items-center gap-3 text-sm font-medium border ${statusMsg.type === 'success' ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-rose-50 text-rose-800 border-rose-200'
                    }`}>
                    {statusMsg.type === 'success' ? <CheckCircle2 className="w-5 h-5 shrink-0" /> : <AlertCircle className="w-5 h-5 shrink-0" />}
                    <span>{statusMsg.text}</span>
                </div>
            )}

            {showNewForm && (
                <form onSubmit={handleCreateProduct} className="bg-white p-6 rounded-xl border border-cg-blue/40 shadow-md mb-8 space-y-5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                        <h2 className="text-lg font-bold text-slate-800">Publicar Nuevo Producto</h2>
                        <span className="text-xs text-slate-500 flex items-center gap-1">
                            <Sparkles className="w-3.5 h-3.5 text-cg-blue" />
                            Elige un preset para rellenar valores comunes
                        </span>
                    </div>

                    {/* Presets Rápidos de Creación */}
                    <div>
                        <label className="block text-xs font-bold text-slate-600 uppercase tracking-wide mb-2">
                            Tipo de Producto (Preset)
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                            {PRODUCT_PRESETS.map((preset) => {
                                const isActive = selectedPreset === preset.id;
                                return (
                                    <button
                                        key={preset.id}
                                        type="button"
                                        onClick={() => applyPreset(preset)}
                                        className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                                            isActive
                                                ? 'bg-sky-50 border-cg-blue ring-2 ring-cg-blue/20'
                                                : 'bg-slate-50 border-slate-200 hover:bg-white hover:border-cg-blue/50'
                                        }`}
                                    >
                                        <span className={`block text-xs font-extrabold ${isActive ? 'text-cg-blue' : 'text-slate-800'}`}>
                                            {preset.label}
                                        </span>
                                        <span className="block text-[11px] text-slate-500 mt-0.5 leading-snug">
                                            {preset.hint}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        <div className="sm:col-span-2">
                            <label className="block text-xs font-bold text-slate-600 mb-1">Nombre *</label>
                            <input type="text" required placeholder="Ej: Blue-Eyes White Dragon" value={newProduct.name} onChange={(e) => setNewProduct({ ...newProduct, name: e.target.value })} className="w-full border rounded-lg px-3 py-2 text-sm" />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-600 mb-1">TCG / Categoría *</label>
                            <select value={newProduct.tcg} onChange={(e) => setNewProduct({ ...newProduct, tcg: e.target.value })} className="w-full border rounded-lg px-3 py-2 text-sm bg-white">
                                <option value="Pokémon">Pokémon</option>
                                <option value="Yu-Gi-Oh!">Yu-Gi-Oh!</option>
                                <option value="Kingdom Beast">Kingdom Beast</option>
                                <option value="One Piece">One Piece</option>
                                <option value="Magic: The Gathering">Magic: The Gathering</option>
                                <option value="Accesorios">Accesorios</option>
                                <option value="Promo">Promo</option>
                                <option value="Otros">Otros</option>
                            </select>
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-600 mb-1">Condición</label>
                            <input type="text" placeholder="NM, LP, Sellado, Nuevo..." value={newProduct.condition} onChange={(e) => setNewProduct({ ...newProduct, condition: e.target.value })} className="w-full border rounded-lg px-3 py-2 text-sm" />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-600 mb-1">Expansión / Línea</label>
                            <input type="text" placeholder="Ej: 25th Anniversary, Colombian Games..." value={newProduct.expansion} onChange={(e) => setNewProduct({ ...newProduct, expansion: e.target.value })} className="w-full border rounded-lg px-3 py-2 text-sm" />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-600 mb-1">Rareza / Tipo</label>
                            <input type="text" placeholder="Ej: Secret Rare, Sellado..." value={newProduct.rarity} onChange={(e) => setNewProduct({ ...newProduct, rarity: e.target.value })} className="w-full border rounded-lg px-3 py-2 text-sm" />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-600 mb-1">Precio (COP) *</label>
                            <input type="number" required min="0" placeholder="150000" value={newProduct.price} onChange={(e) => setNewProduct({ ...newProduct, price: e.target.value })} className="w-full border rounded-lg px-3 py-2 text-sm" />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-600 mb-1">Stock *</label>
                            <input type="number" required min="0" value={newProduct.stock} onChange={(e) => setNewProduct({ ...newProduct, stock: e.target.value })} className="w-full border rounded-lg px-3 py-2 text-sm" />
                        </div>
                        <div className="sm:col-span-2">
                            <label className="block text-xs font-bold text-slate-600 mb-1">URLs de Imágenes (Opcional, separadas por comas)</label>
                            <input type="text" placeholder="https://img1.jpg, https://img2.jpg" value={newProduct.images} onChange={(e) => setNewProduct({ ...newProduct, images: e.target.value })} className="w-full border rounded-lg px-3 py-2 text-sm" />
                        </div>
                        <div className="sm:col-span-2">
                            <label className="block text-xs font-bold text-slate-600 mb-1">Descripción</label>
                            <input type="text" placeholder="Detalles de la carta o producto..." value={newProduct.description} onChange={(e) => setNewProduct({ ...newProduct, description: e.target.value })} className="w-full border rounded-lg px-3 py-2 text-sm" />
                        </div>
                    </div>
                    <div className="flex justify-end gap-3 pt-2">
                        <button
                            type="button"
                            onClick={() => { setNewProduct(INITIAL_NEW_PRODUCT); setSelectedPreset(null); }}
                            className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-600 font-semibold rounded-lg text-xs cursor-pointer"
                        >
                            Limpiar Campos
                        </button>
                        <button
                            type="submit"
                            disabled={savingId === 'new'}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-6 py-2.5 rounded-lg text-sm flex items-center gap-2 cursor-pointer disabled:opacity-60"
                        >
                            <Plus className="w-4 h-4" /> {savingId === 'new' ? 'Guardando...' : 'Guardar Producto'}
                        </button>
                    </div>
                </form>
            )}

            {editingDetailId && currentEditValues && (
                <div className="bg-slate-50 p-6 rounded-xl border-2 border-cg-blue shadow-lg mb-8 space-y-4">
                    <div className="flex justify-between items-center border-b border-slate-200 pb-3">
                        <h2 className="text-lg font-bold text-slate-900">Editando Detallado: #{currentEditValues.id} - {currentEditValues.name}</h2>
                        <button onClick={() => setEditingDetailId(null)} className="text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer">Cerrar</button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        <div className="sm:col-span-2">
                            <label className="block text-xs font-bold text-slate-600 mb-1">Nombre</label>
                            <input type="text" value={currentEditValues.name} onChange={(e) => handleFieldChange(editingDetailId, 'name', e.target.value)} className="w-full border bg-white rounded-lg px-3 py-2 text-sm" />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-600 mb-1">TCG / Categoría</label>
                            <input type="text" value={currentEditValues.tcg} onChange={(e) => handleFieldChange(editingDetailId, 'tcg', e.target.value)} className="w-full border bg-white rounded-lg px-3 py-2 text-sm" />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-600 mb-1">Precio (COP)</label>
                            <input type="number" value={currentEditValues.price} onChange={(e) => handleFieldChange(editingDetailId, 'price', e.target.value)} className="w-full border bg-white rounded-lg px-3 py-2 text-sm font-bold" />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-600 mb-1">Stock</label>
                            <input type="number" value={currentEditValues.stock} onChange={(e) => handleFieldChange(editingDetailId, 'stock', e.target.value)} className="w-full border bg-white rounded-lg px-3 py-2 text-sm font-bold" />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-600 mb-1">Condición</label>
                            <input type="text" value={currentEditValues.condition} onChange={(e) => handleFieldChange(editingDetailId, 'condition', e.target.value)} className="w-full border bg-white rounded-lg px-3 py-2 text-sm" />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-600 mb-1">Expansión / Set</label>
                            <input type="text" value={currentEditValues.expansion} onChange={(e) => handleFieldChange(editingDetailId, 'expansion', e.target.value)} className="w-full border bg-white rounded-lg px-3 py-2 text-sm" />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-600 mb-1">Rareza / Tipo</label>
                            <input type="text" value={currentEditValues.rarity || ''} onChange={(e) => handleFieldChange(editingDetailId, 'rarity', e.target.value)} className="w-full border bg-white rounded-lg px-3 py-2 text-sm" />
                        </div>
                        <div className="sm:col-span-2 lg:col-span-4">
                            <label className="block text-xs font-bold text-slate-600 mb-1">URLs de Imágenes (Separadas por comas)</label>
                            <input
                                type="text"
                                value={Array.isArray(currentEditValues.images) ? currentEditValues.images.join(', ') : currentEditValues.images}
                                onChange={(e) => handleFieldChange(editingDetailId, 'images', e.target.value)}
                                className="w-full border bg-white rounded-lg px-3 py-2 text-sm font-mono text-xs"
                            />
                        </div>
                        <div className="sm:col-span-2 lg:col-span-4">
                            <label className="block text-xs font-bold text-slate-600 mb-1">Descripción</label>
                            <textarea value={currentEditValues.description} onChange={(e) => handleFieldChange(editingDetailId, 'description', e.target.value)} rows="2" className="w-full border bg-white rounded-lg px-3 py-2 text-sm" />
                        </div>
                    </div>

                    <div className="flex justify-end gap-3 pt-2">
                        <button onClick={() => setEditingDetailId(null)} className="px-4 py-2 bg-slate-200 text-slate-700 font-bold text-xs rounded-lg cursor-pointer">Cancelar</button>
                        <button
                            onClick={() => handleUpdateProduct(currentEditValues)}
                            disabled={savingId === editingDetailId}
                            className="px-6 py-2 bg-cg-blue hover:bg-cg-blue-dark text-white font-bold text-xs rounded-lg flex items-center gap-1.5 cursor-pointer"
                        >
                            <Save className="w-4 h-4" /> {savingId === editingDetailId ? 'Guardando...' : 'Guardar Cambios Completos'}
                        </button>
                    </div>
                </div>
            )}

            {/* Barra de Filtros */}
            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs mb-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-700 uppercase tracking-wider">
                        <Filter className="w-4 h-4 text-cg-blue" />
                        <span>Filtros de Inventario</span>
                        <span className="text-slate-400 font-semibold normal-case">
                            ({filteredProducts.length} {filteredProducts.length === 1 ? 'producto' : 'productos'})
                        </span>
                    </div>
                    {hasActiveFilters && (
                        <button
                            type="button"
                            onClick={resetFilters}
                            className="text-xs font-semibold text-rose-600 hover:text-rose-700 flex items-center gap-1 cursor-pointer"
                        >
                            <X className="w-3.5 h-3.5" />
                            Limpiar filtros
                        </button>
                    )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    {/* Búsqueda rápida */}
                    <div className="relative">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                            type="text"
                            placeholder="Buscar nombre, ID, set..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full border border-slate-300 rounded-lg pl-9 pr-3 py-2 text-xs sm:text-sm text-slate-700 focus:outline-none focus:border-cg-blue"
                        />
                    </div>

                    {/* Categoría / TCG */}
                    <select
                        value={filterTcg}
                        onChange={(e) => setFilterTcg(e.target.value)}
                        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs sm:text-sm bg-white text-slate-700 focus:outline-none focus:border-cg-blue cursor-pointer"
                    >
                        {filterOptions.tcgs.map((tcg) => (
                            <option key={tcg} value={tcg}>
                                {tcg === 'Todos' ? 'Categoría: Todas' : `Categoría: ${tcg}`}
                            </option>
                        ))}
                    </select>

                    {/* Rareza */}
                    <select
                        value={filterRarity}
                        onChange={(e) => setFilterRarity(e.target.value)}
                        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs sm:text-sm bg-white text-slate-700 focus:outline-none focus:border-cg-blue cursor-pointer"
                    >
                        {filterOptions.rarities.map((rarity) => (
                            <option key={rarity} value={rarity}>
                                {rarity === 'Todas' ? 'Rareza: Todas' : `Rareza: ${rarity}`}
                            </option>
                        ))}
                    </select>

                    {/* Condición */}
                    <select
                        value={filterCondition}
                        onChange={(e) => setFilterCondition(e.target.value)}
                        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs sm:text-sm bg-white text-slate-700 focus:outline-none focus:border-cg-blue cursor-pointer"
                    >
                        {filterOptions.conditions.map((cond) => (
                            <option key={cond} value={cond}>
                                {cond === 'Todas' ? 'Condición: Todas' : `Condición: ${cond}`}
                            </option>
                        ))}
                    </select>

                    {/* Estado de Stock */}
                    <select
                        value={filterStock}
                        onChange={(e) => setFilterStock(e.target.value)}
                        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs sm:text-sm bg-white text-slate-700 focus:outline-none focus:border-cg-blue cursor-pointer"
                    >
                        <option value="Todos">Stock: Todos</option>
                        <option value="Disponible">Solo disponibles</option>
                        <option value="Agotado">Solo agotados</option>
                    </select>
                </div>
            </div>

            {/* Tabla Principal */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-x-auto">
                <table className="w-full text-left border-collapse">
                    <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500 font-bold">
                            <th className="p-4">Producto</th>
                            <th className="p-4">Categoría / Detalle</th>
                            <th className="p-4">Precio (COP)</th>
                            <th className="p-4">Stock</th>
                            <th className="p-4 text-right">Acciones</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                        {loading ? (
                            <tr><td colSpan="5" className="p-8 text-center text-slate-400">Cargando inventario...</td></tr>
                        ) : paginatedProducts.length === 0 ? (
                            <tr>
                                <td colSpan="5" className="p-8 text-center text-slate-500 text-sm">
                                    No se encontraron productos que coincidan con los filtros seleccionados.
                                </td>
                            </tr>
                        ) : (
                            paginatedProducts.map((product) => {
                                const current = localEdits[product.id] || product;
                                const isModified = Boolean(localEdits[product.id]);
                                const thumbnail = Array.isArray(current.images) && current.images.length > 0 ? current.images[0] : FALLBACK_IMAGE;

                                return (
                                    <tr key={product.id} className="hover:bg-slate-50/70">
                                        <td className="p-4">
                                            <div className="flex items-center gap-3">
                                                <img
                                                    src={thumbnail}
                                                    alt={product.name}
                                                    onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = FALLBACK_IMAGE; }}
                                                    className="w-10 h-12 object-contain rounded bg-slate-100 p-0.5 border"
                                                />
                                                <div>
                                                    <span className="font-bold text-slate-800 block">{current.name}</span>
                                                    <span className="text-xs text-slate-400">
                                                        ID #{product.id} • {Array.isArray(current.images) ? current.images.length : 1} foto(s)
                                                        {current.expansion ? ` • ${current.expansion}` : ''}
                                                    </span>
                                                </div>
                                            </div>
                                        </td>

                                        <td className="p-4">
                                            <span className="text-xs font-bold text-cg-blue block">{current.tcg}</span>
                                            <div className="flex flex-wrap gap-1 mt-1">
                                                {current.condition && (
                                                    <span className="text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 px-1.5 py-0.5 rounded">
                                                        {current.condition}
                                                    </span>
                                                )}
                                                {current.rarity && (
                                                    <span className="text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 px-1.5 py-0.5 rounded">
                                                        {current.rarity}
                                                    </span>
                                                )}
                                            </div>
                                        </td>

                                        <td className="p-4">
                                            <input
                                                type="number"
                                                value={current.price}
                                                onChange={(e) => handleFieldChange(product.id, 'price', e.target.value)}
                                                className="w-32 border rounded px-2 py-1 text-sm font-bold text-slate-800 focus:outline-none focus:border-cg-blue"
                                            />
                                        </td>

                                        <td className="p-4">
                                            <input
                                                type="number" min="0"
                                                value={current.stock}
                                                onChange={(e) => handleFieldChange(product.id, 'stock', e.target.value)}
                                                className={`w-20 border rounded px-2 py-1 text-sm font-bold ${Number(current.stock) === 0 ? 'bg-rose-50 text-rose-700' : ''}`}
                                            />
                                        </td>

                                        <td className="p-4 text-right space-x-2 whitespace-nowrap">
                                            <button
                                                onClick={() => setEditingDetailId(product.id)}
                                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                                                title="Editar imágenes y detalles avanzados"
                                            >
                                                <Edit3 className="w-3.5 h-3.5" /> Editar
                                            </button>

                                            <button
                                                onClick={() => handleUpdateProduct(current)}
                                                disabled={savingId === product.id}
                                                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${isModified ? 'bg-cg-blue text-white shadow-xs' : 'bg-slate-100 text-slate-600'
                                                    }`}
                                            >
                                                <Save className="w-3.5 h-3.5" /> Guardar
                                            </button>

                                            <button
                                                onClick={() => handleDeleteProduct(product.id, product.name)}
                                                className="inline-flex items-center p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                                            >
                                                <Trash2 className="w-4 h-4" />
                                            </button>
                                        </td>
                                    </tr>
                                );
                            })
                        )}
                    </tbody>
                </table>
            </div>

            {/* Paginación (Segmentación de 10 en 10) */}
            {!loading && filteredProducts.length > ITEMS_PER_PAGE && (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mt-5 bg-white px-5 py-3.5 rounded-xl border border-slate-200 text-xs">
                    <span className="text-slate-500">
                        Mostrando{' '}
                        <strong className="text-slate-800">
                            {(currentPage - 1) * ITEMS_PER_PAGE + 1}–{Math.min(currentPage * ITEMS_PER_PAGE, filteredProducts.length)}
                        </strong>{' '}
                        de <strong className="text-slate-800">{filteredProducts.length}</strong> productos
                    </span>

                    <div className="flex items-center gap-1.5 flex-wrap justify-center">
                        <button
                            type="button"
                            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                            disabled={currentPage === 1}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        >
                            <ChevronLeft className="w-4 h-4" />
                            Anterior
                        </button>

                        {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
                            <button
                                key={page}
                                type="button"
                                onClick={() => setCurrentPage(page)}
                                className={`min-w-[32px] h-8 px-2 rounded-lg font-bold transition-colors cursor-pointer ${
                                    currentPage === page
                                        ? 'bg-cg-blue text-white shadow-xs'
                                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                }`}
                            >
                                {page}
                            </button>
                        ))}

                        <button
                            type="button"
                            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                            disabled={currentPage === totalPages}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        >
                            Siguiente
                            <ChevronRight className="w-4 h-4" />
                        </button>
                    </div>
                </div>
            )}
                </>
            )}
        </div>
    );
};