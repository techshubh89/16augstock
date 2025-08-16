'use client';

import { useState, useEffect } from 'react';

interface Settings {
  capital: number;
  riskRegular: number;
  riskPenny: number;
  pennyCapPerPosition: number;
  totalPennyCap: number;
}

interface Order {
  id: string;
  date: string;
  symbol: string;
  isPenny: boolean;
  triggerPrice: number;
  stopPrice: number;
  targetPrice: number;
}

interface Position {
  id: string;
  date: string;
  symbol: string;
  isPenny: boolean;
  entryPrice: number;
  stopPrice: number;
  targetPrice: number;
  qty: number;
  entryNotional: number;
  lastPrice: number;
  exitPrice: number;
  status: 'Open' | 'Closed';
}

const defaultSettings: Settings = {
  capital: 100000,
  riskRegular: 0.0075,
  riskPenny: 0.005,
  pennyCapPerPosition: 0.03,
  totalPennyCap: 0.10,
};

export default function StockAgentDashboard() {
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const [orders, setOrders] = useState<Order[]>([]);
  const [positions, setPositions] = useState<Position[]>([]);
  const [pasteSignals, setPasteSignals] = useState('');
  const [newOrder, setNewOrder] = useState({
    date: new Date().toISOString().split('T')[0],
    symbol: '',
    isPenny: false,
    triggerPrice: 0,
    stopPrice: 0,
    targetPrice: 0,
  });

  useEffect(() => {
    const savedSettings = localStorage.getItem('stockAgent_settings');
    const savedOrders = localStorage.getItem('stockAgent_orders');
    const savedPositions = localStorage.getItem('stockAgent_positions');

    if (savedSettings) setSettings(JSON.parse(savedSettings));
    if (savedOrders) setOrders(JSON.parse(savedOrders));
    if (savedPositions) setPositions(JSON.parse(savedPositions));
  }, []);

  useEffect(() => {
    localStorage.setItem('stockAgent_settings', JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    localStorage.setItem('stockAgent_orders', JSON.stringify(orders));
  }, [orders]);

  useEffect(() => {
    localStorage.setItem('stockAgent_positions', JSON.stringify(positions));
  }, [positions]);

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      minimumFractionDigits: 2,
    }).format(amount);
  };

  const calculateOrderMetrics = (order: Order) => {
    const riskAmt = settings.capital * (order.isPenny ? settings.riskPenny : settings.riskRegular);
    const riskPerShare = order.triggerPrice - order.stopPrice;
    const qtyRisk = Math.floor(riskAmt / riskPerShare);
    const pennyMaxQty = order.isPenny ? Math.floor((settings.capital * settings.pennyCapPerPosition) / order.triggerPrice) : 0;
    const finalQty = order.isPenny ? Math.min(qtyRisk, pennyMaxQty) : qtyRisk;
    const notional = order.triggerPrice * finalQty;
    const orderText = `BUY stop ${order.triggerPrice} SL ${order.stopPrice} T1 ${order.targetPrice} Qty ${finalQty}`;

    return { riskAmt, riskPerShare, qtyRisk, pennyMaxQty, finalQty, notional, orderText };
  };

  const getPennyWarning = (newNotional: number) => {
    const openPennyNotional = positions
      .filter(p => p.isPenny && p.status === 'Open')
      .reduce((sum, p) => sum + p.entryNotional, 0);
    const totalPennyNotional = openPennyNotional + newNotional;
    const percentage = totalPennyNotional / settings.capital;
    return { percentage, isOverLimit: percentage > settings.totalPennyCap };
  };

  const parseSignals = () => {
    const lines = pasteSignals.trim().split('\n');
    const newOrders: Order[] = [];
    
    lines.forEach((line, index) => {
      const parts = line.split(',').map(p => p.trim());
      if (parts.length >= 5) {
        const [symbol, isPennyStr, trigger, stop, target, date] = parts;
        const isPenny = isPennyStr.toLowerCase() === 'true';
        const order: Order = {
          id: Date.now() + index.toString(),
          date: date || new Date().toISOString().split('T')[0],
          symbol: symbol.toUpperCase(),
          isPenny,
          triggerPrice: parseFloat(trigger),
          stopPrice: parseFloat(stop),
          targetPrice: parseFloat(target),
        };
        newOrders.push(order);
      }
    });

    setOrders(prev => [...prev, ...newOrders]);
    setPasteSignals('');
  };

  const addManualOrder = () => {
    if (!newOrder.symbol || !newOrder.triggerPrice || !newOrder.stopPrice || !newOrder.targetPrice) return;
    
    const order: Order = {
      id: Date.now().toString(),
      ...newOrder,
      symbol: newOrder.symbol.toUpperCase(),
    };
    
    setOrders(prev => [...prev, order]);
    setNewOrder({
      date: new Date().toISOString().split('T')[0],
      symbol: '',
      isPenny: false,
      triggerPrice: 0,
      stopPrice: 0,
      targetPrice: 0,
    });
  };

  const deleteOrder = (id: string) => {
    setOrders(prev => prev.filter(o => o.id !== id));
  };

  const copyOrderText = (orderText: string) => {
    navigator.clipboard.writeText(orderText);
  };

  const moveOrdersToPositions = () => {
    const selectedOrders = orders.filter(o => o.triggerPrice > 0);
    const newPositions: Position[] = selectedOrders.map(order => {
      const { finalQty } = calculateOrderMetrics(order);
      return {
        id: Date.now() + Math.random().toString(),
        date: order.date,
        symbol: order.symbol,
        isPenny: order.isPenny,
        entryPrice: order.triggerPrice,
        stopPrice: order.stopPrice,
        targetPrice: order.targetPrice,
        qty: finalQty,
        entryNotional: order.triggerPrice * finalQty,
        lastPrice: order.triggerPrice,
        exitPrice: 0,
        status: 'Open' as const,
      };
    });
    
    setPositions(prev => [...prev, ...newPositions]);
    setOrders([]);
  };

  const updatePosition = (id: string, field: keyof Position, value: any) => {
    setPositions(prev => prev.map(p => {
      if (p.id === id) {
        const updated = { ...p, [field]: value };
        if (field === 'exitPrice' && value > 0) {
          updated.status = 'Closed';
        }
        if (field === 'entryPrice' || field === 'qty') {
          updated.entryNotional = updated.entryPrice * updated.qty;
        }
        return updated;
      }
      return p;
    }));
  };

  const deletePosition = (id: string) => {
    setPositions(prev => prev.filter(p => p.id !== id));
  };

  const exportCSV = (data: any[], filename: string) => {
    const headers = Object.keys(data[0] || {}).join(',');
    const rows = data.map(row => Object.values(row).join(','));
    const csv = [headers, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  const importCSV = (event: React.ChangeEvent<HTMLInputElement>, type: 'orders' | 'positions') => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      const lines = text.split('\n');
      const headers = lines[0].split(',');
      const data = lines.slice(1).filter(line => line.trim()).map(line => {
        const values = line.split(',');
        const obj: any = {};
        headers.forEach((header, index) => {
          obj[header.trim()] = values[index]?.trim();
        });
        return obj;
      });

      if (type === 'orders') {
        setOrders(data.map((item, index) => ({
          id: Date.now() + index.toString(),
          date: item.date || new Date().toISOString().split('T')[0],
          symbol: item.symbol || '',
          isPenny: item.isPenny === 'true',
          triggerPrice: parseFloat(item.triggerPrice) || 0,
          stopPrice: parseFloat(item.stopPrice) || 0,
          targetPrice: parseFloat(item.targetPrice) || 0,
        })));
      } else {
        setPositions(data.map((item, index) => ({
          id: Date.now() + index.toString(),
          date: item.date || new Date().toISOString().split('T')[0],
          symbol: item.symbol || '',
          isPenny: item.isPenny === 'true',
          entryPrice: parseFloat(item.entryPrice) || 0,
          stopPrice: parseFloat(item.stopPrice) || 0,
          targetPrice: parseFloat(item.targetPrice) || 0,
          qty: parseInt(item.qty) || 0,
          entryNotional: parseFloat(item.entryNotional) || 0,
          lastPrice: parseFloat(item.lastPrice) || 0,
          exitPrice: parseFloat(item.exitPrice) || 0,
          status: item.exitPrice > 0 ? 'Closed' as const : 'Open' as const,
        })));
      }
    };
    reader.readAsText(file);
  };

  const kpis = {
    startingCapital: settings.capital,
    openPositions: positions.filter(p => p.status === 'Open').length,
    realizedPnL: positions.filter(p => p.status === 'Closed').reduce((sum, p) => sum + (p.exitPrice - p.entryPrice) * p.qty, 0),
    unrealizedPnL: positions.filter(p => p.status === 'Open').reduce((sum, p) => sum + (p.lastPrice - p.entryPrice) * p.qty, 0),
    openPennyNotionalPct: positions.filter(p => p.isPenny && p.status === 'Open').reduce((sum, p) => sum + p.entryNotional, 0) / settings.capital,
  };

  return (
    <div className="min-h-screen bg-gray-50 p-4">
      <div className="max-w-7xl mx-auto">
        <h1 className="text-3xl font-bold text-gray-900 mb-8 text-center">Stock Agent – Path B</h1>
        
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 mb-8">
          <div className="bg-white rounded-lg shadow p-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-4">KPIs</h3>
            <div className="space-y-3">
              <div className="flex justify-between">
                <span className="text-gray-600">Starting Capital:</span>
                <span className="font-medium">{formatCurrency(kpis.startingCapital)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">Open Positions:</span>
                <span className="font-medium">{kpis.openPositions}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">Realized P&L:</span>
                <span className={`font-medium ${kpis.realizedPnL >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                  {formatCurrency(kpis.realizedPnL)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">Unrealized P&L:</span>
                <span className={`font-medium ${kpis.unrealizedPnL >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                  {formatCurrency(kpis.unrealizedPnL)}
                </span>
              </div>
              <div className="space-y-2">
                <div className="flex justify-between">
                  <span className="text-gray-600">Penny Notional %:</span>
                  <span className="font-medium">{(kpis.openPennyNotionalPct * 100).toFixed(2)}%</span>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-2">
                  <div 
                    className={`h-2 rounded-full ${kpis.openPennyNotionalPct > settings.totalPennyCap ? 'bg-red-500' : 'bg-green-500'}`}
                    style={{ width: `${Math.min(kpis.openPennyNotionalPct * 100, 100)}%` }}
                  ></div>
                </div>
                <div className="text-center">
                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                    kpis.openPennyNotionalPct > settings.totalPennyCap 
                      ? 'bg-red-100 text-red-800' 
                      : 'bg-green-100 text-green-800'
                  }`}>
                    {kpis.openPennyNotionalPct > settings.totalPennyCap ? 'OVER LIMIT' : 'OK'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-lg shadow p-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-4">Settings</h3>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Capital (₹)</label>
                <input
                  type="number"
                  step="1000"
                  value={settings.capital}
                  onChange={(e) => setSettings(prev => ({ ...prev, capital: parseFloat(e.target.value) || 0 }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Risk Regular</label>
                <input
                  type="number"
                  step="0.0001"
                  value={settings.riskRegular}
                  onChange={(e) => setSettings(prev => ({ ...prev, riskRegular: parseFloat(e.target.value) || 0 }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Risk Penny</label>
                <input
                  type="number"
                  step="0.0001"
                  value={settings.riskPenny}
                  onChange={(e) => setSettings(prev => ({ ...prev, riskPenny: parseFloat(e.target.value) || 0 }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Penny Cap Per Position</label>
                <input
                  type="number"
                  step="0.001"
                  value={settings.pennyCapPerPosition}
                  onChange={(e) => setSettings(prev => ({ ...prev, pennyCapPerPosition: parseFloat(e.target.value) || 0 }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Total Penny Cap</label>
                <input
                  type="number"
                  step="0.001"
                  value={settings.totalPennyCap}
                  onChange={(e) => setSettings(prev => ({ ...prev, totalPennyCap: parseFloat(e.target.value) || 0 }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
          </div>

          <div className="bg-white rounded-lg shadow p-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-4">Orders</h3>
            
            <div className="mb-4">
              <label className="block text-sm font-medium text-gray-700 mb-2">Paste Signals</label>
              <textarea
                value={pasteSignals}
                onChange={(e) => setPasteSignals(e.target.value)}
                placeholder="SYMBOL, IsPenny, Trigger, Stop, Target, [Date]"
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                rows={3}
              />
              <button
                onClick={parseSignals}
                className="mt-2 px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                Parse
              </button>
            </div>

            <div className="mb-4 p-4 border border-gray-200 rounded-md">
              <h4 className="text-sm font-medium text-gray-900 mb-3">Manual Add Row</h4>
              <div className="grid grid-cols-2 gap-2 mb-3">
                <input
                  type="date"
                  value={newOrder.date}
                  onChange={(e) => setNewOrder(prev => ({ ...prev, date: e.target.value }))}
                  className="px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <input
                  type="text"
                  placeholder="Symbol"
                  value={newOrder.symbol}
                  onChange={(e) => setNewOrder(prev => ({ ...prev, symbol: e.target.value }))}
                  className="px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="grid grid-cols-3 gap-2 mb-3">
                <input
                  type="number"
                  step="0.01"
                  placeholder="Trigger"
                  value={newOrder.triggerPrice || ''}
                  onChange={(e) => setNewOrder(prev => ({ ...prev, triggerPrice: parseFloat(e.target.value) || 0 }))}
                  className="px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <input
                  type="number"
                  step="0.01"
                  placeholder="Stop"
                  value={newOrder.stopPrice || ''}
                  onChange={(e) => setNewOrder(prev => ({ ...prev, stopPrice: parseFloat(e.target.value) || 0 }))}
                  className="px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <input
                  type="number"
                  step="0.01"
                  placeholder="Target"
                  value={newOrder.targetPrice || ''}
                  onChange={(e) => setNewOrder(prev => ({ ...prev, targetPrice: parseFloat(e.target.value) || 0 }))}
                  className="px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="flex items-center gap-2 mb-3">
                <input
                  type="checkbox"
                  id="isPenny"
                  checked={newOrder.isPenny}
                  onChange={(e) => setNewOrder(prev => ({ ...prev, isPenny: e.target.checked }))}
                  className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
                />
                <label htmlFor="isPenny" className="text-sm text-gray-700">Is Penny</label>
              </div>
              <button
                onClick={addManualOrder}
                className="w-full px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-green-500"
              >
                Add
              </button>
            </div>

            <div className="flex gap-2 mb-4">
              <input
                type="file"
                accept=".csv"
                onChange={(e) => importCSV(e, 'orders')}
                className="hidden"
                id="importOrders"
              />
              <label
                htmlFor="importOrders"
                className="px-4 py-2 bg-gray-600 text-white rounded-md hover:bg-gray-700 focus:outline-none focus:ring-2 focus:ring-gray-500 cursor-pointer"
              >
                Import CSV
              </label>
              <button
                onClick={() => exportCSV(orders, 'orders.csv')}
                className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                Export CSV
              </button>
            </div>

            <button
              onClick={moveOrdersToPositions}
              disabled={orders.length === 0}
              className="w-full px-4 py-2 bg-purple-600 text-white rounded-md hover:bg-purple-700 focus:outline-none focus:ring-2 focus:ring-purple-500 disabled:bg-gray-400 disabled:cursor-not-allowed"
            >
              Move selected Orders → Positions
            </button>
          </div>

          <div className="bg-white rounded-lg shadow p-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-4">Positions</h3>
            
            <div className="flex gap-2 mb-4">
              <input
                type="file"
                accept=".csv"
                onChange={(e) => importCSV(e, 'positions')}
                className="hidden"
                id="importPositions"
              />
              <label
                htmlFor="importPositions"
                className="px-4 py-2 bg-gray-600 text-white rounded-md hover:bg-gray-700 focus:outline-none focus:ring-2 focus:ring-gray-500 cursor-pointer"
              >
                Import CSV
              </label>
              <button
                onClick={() => exportCSV(positions, 'positions.csv')}
                className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                Export CSV
              </button>
            </div>
          </div>
        </div>

        {orders.length > 0 && (
          <div className="bg-white rounded-lg shadow mb-8">
            <div className="px-6 py-4 border-b border-gray-200">
              <h3 className="text-lg font-semibold text-gray-900">Orders Table</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Date</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Symbol</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">IsPenny</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Trigger</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Stop</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Target</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">RiskAmt</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">RiskPerShare</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">QtyRisk</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">PennyMaxQty</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">FinalQty</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Notional</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">OrderText</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {orders.map((order) => {
                    const metrics = calculateOrderMetrics(order);
                    const pennyWarning = order.isPenny ? getPennyWarning(metrics.notional) : null;
                    
                    return (
                      <tr key={order.id} className={pennyWarning?.isOverLimit ? 'bg-red-50' : ''}>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{order.date}</td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">{order.symbol}</td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                            order.isPenny ? 'bg-yellow-100 text-yellow-800' : 'bg-blue-100 text-blue-800'
                          }`}>
                            {order.isPenny ? 'Yes' : 'No'}
                          </span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{order.triggerPrice}</td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{order.stopPrice}</td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{order.targetPrice}</td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{formatCurrency(metrics.riskAmt)}</td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{metrics.riskPerShare.toFixed(2)}</td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{metrics.qtyRisk}</td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                          {order.isPenny ? metrics.pennyMaxQty : '-'}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{metrics.finalQty}</td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{formatCurrency(metrics.notional)}</td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 max-w-xs truncate" title={metrics.orderText}>
                          {metrics.orderText}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                          <div className="flex gap-2">
                            <button
                              onClick={() => copyOrderText(metrics.orderText)}
                              className="text-blue-600 hover:text-blue-900"
                            >
                              Copy
                            </button>
                            <button
                              onClick={() => deleteOrder(order.id)}
                              className="text-red-600 hover:text-red-900"
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {orders.some(o => o.isPenny) && (
              <div className="px-6 py-3 bg-yellow-50 border-t border-yellow-200">
                <p className="text-sm text-yellow-800">
                  ⚠️ Penny stocks with red background exceed the penny cap limit
                </p>
              </div>
            )}
          </div>
        )}

        {positions.length > 0 && (
          <div className="bg-white rounded-lg shadow">
            <div className="px-6 py-4 border-b border-gray-200">
              <h3 className="text-lg font-semibold text-gray-900">Positions Table</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Date</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Symbol</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">IsPenny</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Entry Price</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Stop</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Target</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Qty</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Entry Notional</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Last Price</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Exit Price</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Unrealized P&L</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Realized P&L</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">R-Multiple</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {positions.map((position) => {
                    const unrealizedPnL = position.status === 'Open' ? (position.lastPrice - position.entryPrice) * position.qty : 0;
                    const realizedPnL = position.status === 'Closed' ? (position.exitPrice - position.entryPrice) * position.qty : 0;
                    const rMultiple = position.status === 'Closed' ? 
                      (position.exitPrice - position.entryPrice) / (position.entryPrice - position.stopPrice) : 0;
                    
                    return (
                      <tr key={position.id}>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                          <input
                            type="date"
                            value={position.date}
                            onChange={(e) => updatePosition(position.id, 'date', e.target.value)}
                            className="px-2 py-1 border border-gray-300 rounded text-xs"
                          />
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                          <input
                            type="text"
                            value={position.symbol}
                            onChange={(e) => updatePosition(position.id, 'symbol', e.target.value)}
                            className="px-2 py-1 border border-gray-300 rounded text-xs"
                          />
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                          <input
                            type="checkbox"
                            checked={position.isPenny}
                            onChange={(e) => updatePosition(position.id, 'isPenny', e.target.checked)}
                            className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
                          />
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                          <input
                            type="number"
                            step="0.01"
                            value={position.entryPrice || ''}
                            onChange={(e) => updatePosition(position.id, 'entryPrice', parseFloat(e.target.value) || 0)}
                            className="px-2 py-1 border border-gray-300 rounded text-xs w-20"
                          />
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                          <input
                            type="number"
                            step="0.01"
                            value={position.stopPrice || ''}
                            onChange={(e) => updatePosition(position.id, 'stopPrice', parseFloat(e.target.value) || 0)}
                            className="px-2 py-1 border border-gray-300 rounded text-xs w-20"
                          />
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                          <input
                            type="number"
                            step="0.01"
                            value={position.targetPrice || ''}
                            onChange={(e) => updatePosition(position.id, 'targetPrice', parseFloat(e.target.value) || 0)}
                            className="px-2 py-1 border border-gray-300 rounded text-xs w-20"
                          />
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                          <input
                            type="number"
                            value={position.qty || ''}
                            onChange={(e) => updatePosition(position.id, 'qty', parseInt(e.target.value) || 0)}
                            className="px-2 py-1 border border-gray-300 rounded text-xs w-16"
                          />
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{formatCurrency(position.entryNotional)}</td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                          <input
                            type="number"
                            step="0.01"
                            value={position.lastPrice || ''}
                            onChange={(e) => updatePosition(position.id, 'lastPrice', parseFloat(e.target.value) || 0)}
                            className="px-2 py-1 border border-gray-300 rounded text-xs w-20"
                          />
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                          <input
                            type="number"
                            step="0.01"
                            value={position.exitPrice || ''}
                            onChange={(e) => updatePosition(position.id, 'exitPrice', parseFloat(e.target.value) || 0)}
                            className="px-2 py-1 border border-gray-300 rounded text-xs w-20"
                          />
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                            position.status === 'Open' ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'
                          }`}>
                            {position.status}
                          </span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                          <span className={unrealizedPnL >= 0 ? 'text-green-600' : 'text-red-600'}>
                            {formatCurrency(unrealizedPnL)}
                          </span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                          <span className={realizedPnL >= 0 ? 'text-green-600' : 'text-red-600'}>
                            {formatCurrency(realizedPnL)}
                          </span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                          {position.status === 'Closed' ? rMultiple.toFixed(2) : '-'}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                          <button
                            onClick={() => deletePosition(position.id)}
                            className="text-red-600 hover:text-red-900"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
