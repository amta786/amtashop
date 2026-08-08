/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { Product } from '../types';
import { Plus, Trash2, Edit2, ShieldAlert, Award, Layers, ShoppingBag, DollarSign, Radio, Package, Sparkles, Facebook, Linkedin, Loader2, ChevronDown, ChevronUp, Download, CloudUpload } from 'lucide-react';
import { SellerLocationMarketing } from './SellerLocationMarketing';
import { SellerLiveStudio } from './SellerLiveStudio';
import { S3ImageUploader } from './S3ImageUploader';

export const SellerDashboard: React.FC = () => {
  const { formatPrice } = useApp();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'inventory' | 'live' | 's3_media'>('inventory');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  // Form Fields
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [discount, setDiscount] = useState('0');
  const [category, setCategory] = useState('Electronics');
  const [brand, setBrand] = useState('');
  const [sku, setSku] = useState('');
  const [stock, setStock] = useState('');
  const [description, setDescription] = useState('');
  const [imageLink, setImageLink] = useState('');
  const [videoUrl, setVideoUrl] = useState('');

  // AI Product Extractor States
  const [showExtractor, setShowExtractor] = useState(false);
  const [extractionPlatform, setExtractionPlatform] = useState('Facebook Marketplace');
  const [extractionContent, setExtractionContent] = useState('');
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractionError, setExtractionError] = useState<string | null>(null);
  const [extractionSuccess, setExtractionSuccess] = useState(false);

  const handleExtractProduct = async () => {
    if (!extractionContent.trim()) {
      setExtractionError('Please paste product text or link to extract information.');
      return;
    }

    setIsExtracting(true);
    setExtractionError(null);
    setExtractionSuccess(false);

    try {
      const response = await fetch('/api/products/extract', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          platform: extractionPlatform,
          content: extractionContent
        })
      });

      if (!response.ok) {
        throw new Error('Failed to parse content');
      }

      const data = await response.json();
      if (data.success && data.product) {
        const prod = data.product;
        setName(prod.name || '');
        setPrice(prod.price ? String(prod.price) : '');
        setBrand(prod.brand || '');
        setDescription(prod.description || '');
        setCategory(prod.category || 'Electronics');
        setStock(prod.stock ? String(prod.stock) : '10');
        
        // Auto-generate SKU
        const brandPrefix = (prod.brand || 'GEN').substring(0, 3).replace(/[^a-zA-Z]/g, '').toUpperCase();
        const randomNum = Math.floor(100 + Math.random() * 900);
        setSku(`${brandPrefix || 'GEN'}-${randomNum}`);
        
        setExtractionSuccess(true);
        setShowExtractor(false);
      } else {
        throw new Error(data.message || 'Unknown extraction error');
      }
    } catch (err: any) {
      console.error(err);
      setExtractionError(err.message || 'Failed to extract product details. Please try again.');
    } finally {
      setIsExtracting(false);
    }
  };

  const loadSellerProducts = () => {
    setLoading(true);
    // Fetch products owned by user_seller
    fetch('/api/products?sellerId=user_seller')
      .then(res => res.json())
      .then(data => {
        setProducts(data.items);
        setLoading(false);
      })
      .catch(e => {
        console.error(e);
        setLoading(false);
      });
  };

  const [sellerProfile, setSellerProfile] = useState<any>(null);

  const loadSellerProfile = () => {
    fetch('/api/users/user_seller')
      .then(res => res.json())
      .then(data => setSellerProfile(data))
      .catch(err => console.error('Failed to load seller profile:', err));
  };

  useEffect(() => {
    loadSellerProducts();
    loadSellerProfile();
  }, []);

  const handleOpenCreateModal = () => {
    setEditingProduct(null);
    setName('');
    setPrice('');
    setDiscount('0');
    setCategory('Electronics');
    setBrand('');
    setSku(`APX-${Math.floor(100 + Math.random() * 900)}`);
    setStock('10');
    setDescription('');
    setImageLink('https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=800&auto=format&fit=crop&q=80');
    setVideoUrl('');
    
    // Reset AI Extractor
    setShowExtractor(false);
    setExtractionContent('');
    setExtractionError(null);
    setExtractionSuccess(false);
    
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (prod: Product) => {
    setEditingProduct(prod);
    setName(prod.name);
    setPrice(prod.price.toString());
    setDiscount(prod.discount.toString());
    setCategory(prod.category);
    setBrand(prod.brand);
    setSku(prod.sku);
    setStock(prod.stock.toString());
    setDescription(prod.description);
    setImageLink(prod.images[0]);
    setVideoUrl(prod.videoUrl || '');
    
    // Reset AI Extractor
    setShowExtractor(false);
    setExtractionContent('');
    setExtractionError(null);
    setExtractionSuccess(false);
    
    setIsModalOpen(true);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      name,
      description,
      images: [imageLink || 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=800&auto=format&fit=crop&q=80'],
      price: parseFloat(price),
      discount: parseFloat(discount),
      category,
      brand: brand || 'AWF Brand',
      sku,
      stock: parseInt(stock),
      rating: editingProduct ? editingProduct.rating : 4.5,
      reviewsCount: editingProduct ? editingProduct.reviewsCount : 0,
      tags: [category.toLowerCase(), brand.toLowerCase()],
      specifications: {
        'Origin': 'Imported',
        'Model SKU': sku,
        'Brand Manufacturer': brand || 'AWF Brand'
      },
      variants: [
        { name: 'Model Options', options: ['Standard Edition'] }
      ],
      shippingInfo: {
        weight: 0.5,
        dimensions: '15 x 15 x 15 cm',
        estimatedDays: '3-5 Business Days',
        returnPolicy: '30-day default seller warranty.',
        cost: 0
      },
      sellerId: 'user_seller',
      videoUrl: videoUrl || undefined
    };

    try {
      if (editingProduct) {
        // Edit existing product
        const res = await fetch(`/api/products/${editingProduct.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (res.ok) {
          setIsModalOpen(false);
          loadSellerProducts();
        }
      } else {
        // Create new product
        const res = await fetch('/api/products', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (res.ok) {
          setIsModalOpen(false);
          loadSellerProducts();
        }
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleDeleteProduct = async (productId: string) => {
    if (!confirm('Are you sure you want to delete this product catalog record?')) return;

    try {
      const res = await fetch(`/api/products/${productId}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        loadSellerProducts();
      }
    } catch (e) {
      console.error(e);
    }
  };

  const totalStockCount = products.reduce((sum, p) => sum + p.stock, 0);
  const potentialRevenue = products.reduce((sum, p) => sum + (p.price * (1 - p.discount / 100) * p.stock), 0);

  return (
    <div className="py-6 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8" id="seller-dashboard-view">
      
      {/* Title Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 text-xs font-semibold uppercase tracking-widest mb-2 font-mono">
            <Award className="h-3.5 w-3.5" />
            Seller Studio
          </div>
          <h2 className="text-2xl font-black font-sans tracking-tight text-neutral-900 dark:text-white">
            AWF Merchant Workspace
          </h2>
        </div>

        <button
          onClick={handleOpenCreateModal}
          className="px-4 py-2.5 bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-white dark:hover:bg-neutral-100 dark:text-neutral-950 font-bold text-xs rounded-xl flex items-center gap-2 transition cursor-pointer shadow-lg shadow-black/10"
        >
          <Plus className="h-4 w-4" />
          Add Catalog Product
        </button>
      </div>

      {/* Seller Stats highlights */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 shadow-xs">
          <span className="text-[10px] font-black tracking-widest text-neutral-400 uppercase font-mono">Products listed</span>
          <p className="text-2xl font-black text-neutral-900 dark:text-white mt-1">{products.length} Items</p>
        </div>
        <div className="p-5 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 shadow-xs">
          <span className="text-[10px] font-black tracking-widest text-neutral-400 uppercase font-mono">Warehouse stock</span>
          <p className="text-2xl font-black text-neutral-900 dark:text-white mt-1">{totalStockCount} units</p>
        </div>
        <div className="p-5 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 shadow-xs">
          <span className="text-[10px] font-black tracking-widest text-neutral-400 uppercase font-mono">Inventory Potential Valuation</span>
          <p className="text-2xl font-black font-mono text-neutral-900 dark:text-white mt-1">{formatPrice(potentialRevenue)}</p>
        </div>
        <div className="p-5 rounded-2xl bg-gradient-to-br from-neutral-900 to-neutral-950 border border-neutral-800 shadow-xs text-white relative overflow-hidden">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-amber-500/10 via-transparent to-transparent pointer-events-none" />
          <div className="relative z-10">
            <div className="flex justify-between items-start">
              <span className="text-[10px] font-black tracking-widest text-neutral-400 uppercase font-mono">Platform Commission</span>
              <span className="text-[9px] font-black tracking-wider uppercase font-mono px-2 py-0.5 rounded-full bg-amber-500 text-black">
                {sellerProfile && sellerProfile.totalEarned >= 2000 ? 'Elite' :
                 sellerProfile && sellerProfile.totalEarned >= 500 ? 'Active' :
                 'Standard'}
              </span>
            </div>
            <p className="text-2xl font-black font-mono text-white mt-1">
              {sellerProfile && sellerProfile.totalEarned >= 2000 ? '4.0%' :
               sellerProfile && sellerProfile.totalEarned >= 500 ? '7.0%' :
               '10.0%'}
            </p>
            <p className="text-[9px] text-neutral-400 mt-1 font-sans">
              Postgres Net Earnings: <span className="font-mono text-amber-400 font-bold">{formatPrice(sellerProfile?.totalEarned || 0)}</span>
            </p>
          </div>
        </div>
      </div>

      {/* Tab Switcher */}
      <div className="flex border-b border-neutral-200 dark:border-neutral-800">
        <button
          onClick={() => setActiveTab('inventory')}
          className={`px-6 py-3 text-xs font-black uppercase tracking-wider border-b-2 transition flex items-center gap-2 cursor-pointer ${
            activeTab === 'inventory'
              ? 'border-neutral-900 text-neutral-900 dark:border-white dark:text-white'
              : 'border-transparent text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300'
          }`}
          id="btn-tab-inventory"
        >
          <Package className="h-4 w-4" />
          Inventory Catalog
        </button>
        <button
          onClick={() => setActiveTab('s3_media')}
          className={`px-6 py-3 text-xs font-black uppercase tracking-wider border-b-2 transition flex items-center gap-2 cursor-pointer ${
            activeTab === 's3_media'
              ? 'border-amber-500 text-amber-500 dark:border-amber-400 dark:text-amber-400'
              : 'border-transparent text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300'
          }`}
          id="btn-tab-s3-media"
        >
          <CloudUpload className="h-4 w-4 text-amber-400" />
          AWS S3 Media Bucket
        </button>
        <button
          onClick={() => setActiveTab('live')}
          className={`px-6 py-3 text-xs font-black uppercase tracking-wider border-b-2 transition flex items-center gap-2 cursor-pointer ${
            activeTab === 'live'
              ? 'border-red-500 text-red-500 dark:border-red-500'
              : 'border-transparent text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300'
          }`}
          id="btn-tab-livestream"
        >
          <Radio className="h-4 w-4 text-red-500 animate-pulse" />
          Live Broadcaster Studio
        </button>
      </div>

      {activeTab === 'inventory' ? (
        <>
          {/* Proximity Location Marketing Radar Agent */}
          {!loading && products.length > 0 && (
            <SellerLocationMarketing products={products} />
          )}

          {/* Catalog listing */}
          <div className="bg-white dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 rounded-3xl p-6 shadow-md">
            <h3 className="text-sm font-black tracking-wider text-neutral-400 uppercase font-mono mb-4">
              Merchant Product Inventory Catalog
            </h3>

            {loading ? (
              <div className="py-8 text-center text-xs text-neutral-400">Loading catalog assets...</div>
            ) : products.length === 0 ? (
              <div className="py-12 text-center text-xs text-neutral-400 italic">No products currently active in your storefront.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-neutral-100 dark:border-neutral-800 text-neutral-400">
                      <th className="py-3 px-4 font-bold">Image</th>
                      <th className="py-3 px-4 font-bold">Product Title</th>
                      <th className="py-3 px-4 font-bold">Category</th>
                      <th className="py-3 px-4 font-bold">Price</th>
                      <th className="py-3 px-4 font-bold">Discount</th>
                      <th className="py-3 px-4 font-bold">Stock</th>
                      <th className="py-3 px-4 font-bold">SKU</th>
                      <th className="py-3 px-4 font-bold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {products.map((prod) => (
                      <tr key={prod.id} className="border-b border-neutral-100 dark:border-neutral-800/60 hover:bg-neutral-50/50">
                        <td className="py-3 px-4">
                          <img src={prod.images[0]} alt={prod.name} className="h-10 w-10 rounded object-cover" />
                        </td>
                        <td className="py-3 px-4 font-bold text-neutral-800 dark:text-neutral-200">{prod.name}</td>
                        <td className="py-3 px-4 capitalize text-neutral-500">{prod.category}</td>
                        <td className="py-3 px-4 font-mono font-bold">{formatPrice(prod.price)}</td>
                        <td className="py-3 px-4 font-mono">{prod.discount}%</td>
                        <td className="py-3 px-4">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${prod.stock <= 15 ? 'bg-red-50 text-red-500' : 'bg-green-50 text-green-600 dark:bg-green-950/20'}`}>
                            {prod.stock} left
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono uppercase text-neutral-500">{prod.sku}</td>
                        <td className="py-3 px-4 text-right space-x-2">
                          <button
                            onClick={() => handleOpenEditModal(prod)}
                            className="p-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500 hover:text-neutral-900 rounded transition cursor-pointer"
                            title="Edit product sheet"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => handleDeleteProduct(prod.id)}
                            className="p-1.5 hover:bg-red-50 text-red-400 hover:text-red-600 rounded transition cursor-pointer"
                            title="Delete product"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : activeTab === 's3_media' ? (
        <S3ImageUploader
          onMediaUploaded={(mediaUrl) => {
            loadSellerProducts();
          }}
        />
      ) : (
        <SellerLiveStudio products={products} />
      )}

      {/* CREATE & EDIT PRODUCT SLIDEOVER MODAL */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
          <div className="bg-white dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 p-6 sm:p-8 rounded-2xl w-full max-w-lg space-y-4 shadow-2xl relative max-h-[90vh] overflow-y-auto">
            <h3 className="text-sm font-black tracking-widest text-neutral-400 uppercase font-mono">
              {editingProduct ? `Edit Product Catalog: ${sku}` : 'Add Product Catalog record'}
            </h3>

            {/* AI SOCIAL MEDIA PRODUCT EXTRACTOR (FOR CREATION ONLY) */}
            {!editingProduct && (
              <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden bg-neutral-50/50 dark:bg-neutral-950/20">
                <button
                  type="button"
                  onClick={() => {
                    setShowExtractor(!showExtractor);
                    setExtractionError(null);
                    setExtractionSuccess(false);
                  }}
                  className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-neutral-100/50 dark:hover:bg-neutral-950/40 transition cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <div className="p-1 rounded-md bg-amber-100 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 animate-pulse">
                      <Sparkles className="h-4 w-4" />
                    </div>
                    <div>
                      <span className="text-xs font-black uppercase tracking-wider font-mono text-neutral-700 dark:text-neutral-300">
                        Extract Product from Social Media
                      </span>
                      <p className="text-[10px] text-neutral-400">
                        Paste Facebook, LinkedIn posts or other text to auto-populate fields
                      </p>
                    </div>
                  </div>
                  {showExtractor ? (
                    <ChevronUp className="h-4 w-4 text-neutral-400" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-neutral-400" />
                  )}
                </button>

                {showExtractor && (
                  <div className="p-4 border-t border-neutral-200 dark:border-neutral-800 space-y-3 bg-white dark:bg-neutral-900/50">
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setExtractionPlatform('Facebook Marketplace')}
                        className={`flex-1 py-1.5 px-2 rounded-lg border text-[10px] font-black tracking-wide uppercase font-mono flex items-center justify-center gap-1 transition cursor-pointer ${
                          extractionPlatform === 'Facebook Marketplace'
                            ? 'bg-blue-50 border-blue-200 dark:bg-blue-950/20 dark:border-blue-900 text-blue-600 dark:text-blue-400'
                            : 'border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800'
                        }`}
                      >
                        <Facebook className="h-3 w-3" />
                        Facebook
                      </button>
                      <button
                        type="button"
                        onClick={() => setExtractionPlatform('LinkedIn')}
                        className={`flex-1 py-1.5 px-2 rounded-lg border text-[10px] font-black tracking-wide uppercase font-mono flex items-center justify-center gap-1 transition cursor-pointer ${
                          extractionPlatform === 'LinkedIn'
                            ? 'bg-blue-50 border-blue-200 dark:bg-blue-950/20 dark:border-blue-900 text-blue-600 dark:text-blue-400'
                            : 'border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800'
                        }`}
                      >
                        <Linkedin className="h-3 w-3" />
                        LinkedIn
                      </button>
                      <button
                        type="button"
                        onClick={() => setExtractionPlatform('Other Platform')}
                        className={`flex-1 py-1.5 px-2 rounded-lg border text-[10px] font-black tracking-wide uppercase font-mono flex items-center justify-center gap-1 transition cursor-pointer ${
                          extractionPlatform === 'Other Platform'
                            ? 'bg-amber-50 border-amber-200 dark:bg-amber-950/20 dark:border-amber-900 text-amber-600 dark:text-amber-400'
                            : 'border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800'
                        }`}
                      >
                        <Sparkles className="h-3 w-3" />
                        Other Text
                      </button>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[10px] font-semibold text-neutral-500 uppercase tracking-wider font-mono">
                        Paste Post Content or Product details
                      </label>
                      <textarea
                        rows={3}
                        value={extractionContent}
                        onChange={(e) => setExtractionContent(e.target.value)}
                        placeholder={
                          extractionPlatform === 'Facebook Marketplace'
                            ? "Paste Facebook Marketplace description (e.g. 'Selling beautiful leather jacket, worn once. size M, brand Levi, price $80...')"
                            : extractionPlatform === 'LinkedIn'
                            ? "Paste LinkedIn product announcement or post text..."
                            : "Paste any raw product description or text content..."
                        }
                        className="w-full p-2.5 text-xs bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:outline-hidden"
                      />
                    </div>

                    {extractionError && (
                      <div className="text-[11px] text-red-500 bg-red-50 dark:bg-red-950/20 px-3 py-1.5 rounded-lg border border-red-100 dark:border-red-900/50 flex items-center gap-1.5">
                        <ShieldAlert className="h-3 w-3 shrink-0" />
                        {extractionError}
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={isExtracting}
                      onClick={handleExtractProduct}
                      className="w-full py-2 bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 text-xs font-black tracking-wide uppercase font-mono rounded-lg hover:opacity-90 disabled:opacity-50 transition cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      {isExtracting ? (
                        <>
                          <Loader2 className="h-3 w-3 animate-spin" />
                          Extracting with Gemini AI...
                        </>
                      ) : (
                        <>
                          <Sparkles className="h-3 w-3 text-amber-400 fill-amber-400" />
                          Extract Details
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            )}

            {extractionSuccess && (
              <div className="text-[11px] text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/20 px-3 py-2 rounded-lg border border-emerald-100 dark:border-emerald-900/50 flex items-center gap-1.5 animate-pulse">
                <Sparkles className="h-3.5 w-3.5 text-emerald-500 fill-emerald-500" />
                Gemini AI successfully extracted and pre-filled the form!
              </div>
            )}

            <form onSubmit={handleFormSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">Product Title</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Premium Stoneware Mug"
                    className="w-full px-3 py-1.5 text-xs bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">Product Brand</label>
                  <input
                    type="text"
                    required
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    placeholder="Clay & Co"
                    className="w-full px-3 py-1.5 text-xs bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">Department Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:outline-hidden"
                  >
                    <option>Electronics</option>
                    <option>Fashion & Apparel</option>
                    <option>Home & Living</option>
                    <option>Beauty & Wellness</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">Price (USD)</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    placeholder="29.99"
                    className="w-full px-3 py-1.5 text-xs bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">Discount (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    required
                    value={discount}
                    onChange={(e) => setDiscount(e.target.value)}
                    placeholder="10"
                    className="w-full px-3 py-1.5 text-xs bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">Stock Units</label>
                  <input
                    type="number"
                    required
                    value={stock}
                    onChange={(e) => setStock(e.target.value)}
                    placeholder="45"
                    className="w-full px-3 py-1.5 text-xs bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">SKU Code</label>
                  <input
                    type="text"
                    required
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    placeholder="AT-MECH-09"
                    className="w-full px-3 py-1.5 text-xs bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:outline-hidden font-mono uppercase"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1.5">
                  AWS S3 Image Upload (`product_media` table)
                </label>
                <S3ImageUploader
                  productId={editingProduct?.id}
                  onMediaUploaded={(uploadedUrl) => {
                    setImageLink(uploadedUrl);
                  }}
                  onPrimaryImageSelected={(selectedUrl) => {
                    setImageLink(selectedUrl);
                  }}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
                  Primary Thumbnail / Image Link
                </label>
                <input
                  type="text"
                  required
                  value={imageLink}
                  onChange={(e) => setImageLink(e.target.value)}
                  placeholder="https://images.unsplash.com/photo-... or AWS S3 URL"
                  className="w-full px-3 py-1.5 text-xs bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">Product Demo Video Link (YouTube Embed or direct link - optional)</label>
                <input
                  type="text"
                  value={videoUrl}
                  onChange={(e) => setVideoUrl(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=... or direct MP4 link"
                  className="w-full px-3 py-1.5 text-xs bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">Detailed Description</label>
                <textarea
                  rows={4}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Share a complete specifications breakdown of layout, performance metrics, and materials used."
                  className="w-full px-3 py-1.5 text-xs bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:outline-hidden"
                />
              </div>

              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 py-2 border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 rounded-lg text-xs font-bold text-neutral-700 dark:text-neutral-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 font-bold text-xs rounded-lg hover:bg-neutral-800 transition cursor-pointer"
                >
                  {editingProduct ? 'Update Product Details' : 'Register Product Listing'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
