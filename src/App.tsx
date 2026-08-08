/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback } from 'react';
import { useApp } from './context/AppContext';
import { Product } from './types';
import { Navbar } from './components/Navbar';
import { AuthModal } from './components/AuthModal';
import { HeroBanner } from './components/HeroBanner';
import { CategoryBar } from './components/CategoryBar';
import { ProductCard } from './components/ProductCard';
import { ProductDetails } from './components/ProductDetails';
import { CartWishlistPanel } from './components/CartWishlistPanel';
import { CheckoutModal } from './components/CheckoutModal';
import { AdminDashboard } from './components/AdminDashboard';
import { SellerDashboard } from './components/SellerDashboard';
import { OrderHistory } from './components/OrderHistory';
import { InnovationHub } from './components/InnovationHub';
import { ProductComparisonModal } from './components/ProductComparisonModal';
import { CompareFloatingBar } from './components/CompareFloatingBar';
import { SlidersHorizontal, Grid, RotateCcw, AlertCircle, ShoppingBag, ShieldCheck, CreditCard, Lock } from 'lucide-react';

export default function App() {
  const {
    currentView,
    setView,
    selectedCategory,
    setSelectedCategory,
    searchQuery,
    setSearchQuery,
    theme,
    wishlist,
    t
  } = useApp();

  // Control Drawer & Modal states
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isCartOpen, setIsCartOpen] = useState(false);

  // Products catalogs list states
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [sortOption, setSortOption] = useState('featured'); // 'featured' | 'price-low-high' | 'price-high-low' | 'rating'

  // Load products based on query, department category, and sort parameters
  const loadProducts = useCallback(() => {
    let url = `/api/products?limit=24&sortBy=${sortOption}`;
    if (selectedCategory) {
      url += `&category=${encodeURIComponent(selectedCategory)}`;
    }
    if (searchQuery) {
      url += `&q=${encodeURIComponent(searchQuery)}`;
    }

    fetch(url)
      .then((res) => res.json())
      .then((data) => {
        setProducts(data.items || []);
        setLoading(false);
      })
      .catch((err) => {
        console.error('Error fetching catalog products:', err);
        setLoading(false);
      });
  }, [sortOption, selectedCategory, searchQuery]);

  useEffect(() => {
    // Only query on active catalogs view stages
    if (currentView !== 'home' && currentView !== 'products') return;

    setLoading(true);
    loadProducts();
  }, [currentView, loadProducts]);

  useEffect(() => {
    const handleRefresh = () => loadProducts();
    window.addEventListener('refresh-products', handleRefresh);
    return () => window.removeEventListener('refresh-products', handleRefresh);
  }, [loadProducts]);

  // Set correct dark mode root class
  useEffect(() => {
    const root = window.document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  // Handle wishlist filter toggle on click
  const showOnlyWishlisted = currentView === 'products' && searchQuery === '' && !selectedCategory && sortOption === 'wishlist';

  // Apply visual listings filtering
  const displayedProducts = showOnlyWishlisted
    ? products.filter(p => wishlist.includes(p.id))
    : products;

  const handleResetFilters = () => {
    setSelectedCategory(null);
    setSearchQuery('');
    setSortOption('featured');
    setView('home');
  };

  return (
    <div className="min-h-screen bg-neutral-50 dark:bg-neutral-950 text-neutral-950 dark:text-neutral-50 transition-colors duration-300 font-sans flex flex-col justify-between">
      
      {/* Upper system announcement bar */}
      <div className="bg-neutral-950 dark:bg-neutral-900 text-white text-[10px] sm:text-xs font-mono font-medium py-2 px-4 text-center tracking-widest flex items-center justify-center gap-2 border-b border-white/5 uppercase">
        <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
        <span>TLS Encrypted Secure Payments</span>
        <span className="hidden md:inline text-neutral-500">|</span>
        <span className="hidden md:inline">Compliant PCI-DSS Payment Gateway Systems</span>
        <span className="hidden md:inline text-neutral-500">|</span>
        <span>Free carrier delivery on orders over $50</span>
      </div>

      {/* Main Global Navigation bar */}
      <Navbar
        onOpenAuth={() => setIsAuthOpen(true)}
        onOpenCart={() => setIsCartOpen(true)}
      />

      {/* Primary scrollable container stage */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        
        {/* Router Stage Conditional Switch */}
        {currentView === 'home' || currentView === 'products' ? (
          <div className="space-y-8 animate-fade-in">
            
            {/* Display Hero Banner Slider ONLY on homepage empty searches */}
            {!selectedCategory && !searchQuery && currentView === 'home' && (
              <HeroBanner />
            )}

            {/* Department Categories visual capsule bar */}
            <CategoryBar />

            {/* Main Products catalog listings & tools */}
            <div className="space-y-6 pt-4 border-t border-neutral-200/50 dark:border-neutral-800/80">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                  <h3 className="text-lg font-black font-sans tracking-tight text-neutral-900 dark:text-white flex items-center gap-2">
                    <Grid className="h-4 w-4 text-neutral-400" />
                    {searchQuery ? `Search Results for "${searchQuery}"` : selectedCategory ? `${selectedCategory} Department` : t('home.featured')}
                  </h3>
                  <p className="text-xs text-neutral-400 mt-0.5">
                    {displayedProducts.length} Premium items ready to dispatch
                  </p>
                </div>

                {/* Catalog sorters / Wishlist filter */}
                <div className="flex items-center gap-3 w-full sm:w-auto overflow-x-auto pb-1">
                  <SlidersHorizontal className="h-4 w-4 text-neutral-400 shrink-0" />
                  
                  <button
                    onClick={() => setSortOption(sortOption === 'wishlist' ? 'featured' : 'wishlist')}
                    className={`px-3 py-1 text-xs rounded-full border transition cursor-pointer shrink-0 font-bold ${
                      sortOption === 'wishlist'
                        ? 'bg-neutral-900 border-neutral-900 text-white dark:bg-white dark:border-white dark:text-neutral-950'
                        : 'border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400'
                    }`}
                  >
                    My Saved Wishlist ({wishlist.length})
                  </button>

                  {sortOption !== 'wishlist' && (
                    <select
                      value={sortOption}
                      onChange={(e) => setSortOption(e.target.value)}
                      className="text-xs px-3 py-1 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-full focus:outline-hidden text-neutral-700 dark:text-neutral-300 font-bold"
                    >
                      <option value="featured">Sort: Featured Collection</option>
                      <option value="price-low-high">Price: Low to High</option>
                      <option value="price-high-low">Price: High to Low</option>
                      <option value="rating">Rating: High customer score</option>
                    </select>
                  )}
                </div>
              </div>

              {/* Grid or Loading sheets */}
              {loading ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-6">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <div key={i} className="flex flex-col gap-3 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 p-4 h-[320px] animate-pulse">
                      <div className="aspect-square bg-neutral-100 dark:bg-neutral-800 rounded-xl" />
                      <div className="h-4 w-2/3 bg-neutral-100 dark:bg-neutral-800 rounded" />
                      <div className="h-4 w-1/3 bg-neutral-100 dark:bg-neutral-800 rounded mt-auto" />
                    </div>
                  ))}
                </div>
              ) : displayedProducts.length === 0 ? (
                <div className="text-center py-16 bg-white dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 rounded-3xl space-y-4 max-w-md mx-auto">
                  <div className="h-12 w-12 rounded-full bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center text-neutral-400 mx-auto">
                    <AlertCircle className="h-6 w-6" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-neutral-900 dark:text-white">No products found</h4>
                    <p className="text-xs text-neutral-400 mt-1">Try resetting parameters or refining terms.</p>
                  </div>
                  <button
                    onClick={handleResetFilters}
                    className="px-4 py-2 bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 font-semibold text-xs rounded-lg inline-flex items-center gap-1.5 hover:bg-neutral-800 transition cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset Catalog
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-6">
                  {displayedProducts.map((p) => (
                    <ProductCard key={p.id} product={p} />
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : currentView === 'product-details' ? (
          <ProductDetails />
        ) : currentView === 'checkout' ? (
          <CheckoutModal />
        ) : currentView === 'admin' ? (
          <AdminDashboard />
        ) : currentView === 'seller' ? (
          <SellerDashboard />
        ) : currentView === 'orders' ? (
          <OrderHistory />
        ) : currentView === 'copilot' ? (
          <InnovationHub />
        ) : null}
      </main>

      {/* Global persistent Footer */}
      <footer className="w-full bg-white dark:bg-neutral-900 border-t border-neutral-100 dark:border-neutral-800 py-12 px-4 sm:px-6 lg:px-8 mt-16 transition-colors duration-300">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-center gap-8 text-neutral-500">
          <div className="space-y-2 text-center md:text-left">
            <div className="flex items-center justify-center md:justify-start gap-1">
              <span className="bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950 px-2 py-0.5 rounded font-mono font-black tracking-widest text-xs">
                AWF STORE
              </span>
              <span className="font-sans font-medium tracking-wider text-[10px] uppercase text-neutral-400">
                Studio
              </span>
            </div>
            <p className="text-[11px] leading-relaxed max-w-sm">
              Artisanal gear engineered for supreme acoustics, visual productivity, and daily workplace wellness. Certified safe.
            </p>
          </div>

          {/* Secure system badges */}
          <div className="flex flex-col sm:flex-row gap-6 items-center text-xs">
            <div className="flex gap-4 text-neutral-400">
              <span className="flex items-center gap-1 text-[10px] font-mono font-bold uppercase tracking-widest">
                <ShieldCheck className="h-4 w-4 text-emerald-500" />
                TLS SECURED
              </span>
              <span className="flex items-center gap-1 text-[10px] font-mono font-bold uppercase tracking-widest">
                <CreditCard className="h-4 w-4 text-neutral-400" />
                PCI-DSS COMPLIANT
              </span>
              <span className="flex items-center gap-1 text-[10px] font-mono font-bold uppercase tracking-widest">
                <Lock className="h-4 w-4 text-neutral-400" />
                SSL GATEWAY
              </span>
            </div>
            
            <p className="text-[10px] font-mono text-neutral-400">
              © {new Date().getFullYear()} AWF Store Inc. All rights reserved.
            </p>
          </div>
        </div>
      </footer>

      {/* Global Authentication Modal */}
      <AuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
      />

      {/* Global Persistent Slide-out Basket Drawer */}
      <CartWishlistPanel
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
      />

      {/* Global Product Comparison Modal */}
      <ProductComparisonModal />

      {/* Global Compare Floating Dock */}
      <CompareFloatingBar />
    </div>
  );
}
