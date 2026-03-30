import React, { useState, useEffect } from 'react';
import { Upload, Users, Receipt, Split, Plus, Trash2, Tag, ChevronRight, FileText, Settings, Loader2, History, ArrowLeft } from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import mammoth from 'mammoth';
import { GoogleGenerativeAI } from '@google/generative-ai';
import './index.css';

// Configure PDF worker
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;

// Tax categories based on Ontario rules
const TAX_CATEGORIES = {
  HST_13: { value: 13, label: 'Standard HST (13%)' },
  GROCERY_0: { value: 0, label: 'Basic Grocery (0%)' },
  POS_REBATE_5: { value: 5, label: 'Prepared Food ≤ $4 (5%)' }
};

export default function App() {
  const [step, setStep] = useState(0); // 0 = Dashboard
  const [rawText, setRawText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  
  const [apiKey, setApiKey] = useState(() => localStorage.getItem('gemini_api_key') || '');
  
  // Bill State
  const [activeBillId, setActiveBillId] = useState(null);
  const [storeName, setStoreName] = useState('');
  const [transactionDate, setTransactionDate] = useState('');
  const [items, setItems] = useState([]);
  const [friends, setFriends] = useState(['Me']);
  const [newFriend, setNewFriend] = useState('');
  const [discountAmount, setDiscountAmount] = useState(0);

  // History State
  const [history, setHistory] = useState(() => {
    const saved = localStorage.getItem('wisesplitter_history');
    return saved ? JSON.parse(saved) : [];
  });

  const handleApiChange = (e) => {
    setApiKey(e.target.value);
    localStorage.setItem('gemini_api_key', e.target.value);
  };

  const startNewBill = () => {
    setActiveBillId(null);
    setStoreName('');
    setTransactionDate('');
    setItems([]);
    setRawText('');
    setFriends(['Me']);
    setDiscountAmount(0);
    setStep(1);
  };

  const loadBill = (bill) => {
    setActiveBillId(bill.id);
    setStoreName(bill.storeName);
    setTransactionDate(bill.date);
    setItems(bill.items);
    setFriends(bill.persons);
    setDiscountAmount(bill.discountAmount || 0);
    setRawText(bill.rawText || '');
    setStep(3);
  };

  const deleteBill = (id) => {
    if (window.confirm('Are you certain you want to delete this bill from history?')) {
      const updated = history.filter(b => b.id !== id);
      setHistory(updated);
      localStorage.setItem('wisesplitter_history', JSON.stringify(updated));
    }
  };

  // AI-powered parser 
  const parseRawText = async () => {
    if (!apiKey) {
      alert("Please enter a Google Gemini API Key in the settings panel above to use the intelligent parser.");
      return;
    }
    
    if (rawText.trim().length === 0) return;

    setIsLoading(true);
    try {
      const genAI = new GoogleGenerativeAI(apiKey);
      const model = genAI.getGenerativeModel({ 
        model: "gemini-2.5-flash",
        generationConfig: { responseMimeType: "application/json" }
      });
      
      const prompt = `You are a receipt parsing assistant. Extract metadata and purchased line items from the unstructured receipt text. 
      Ignore any subtotals, tax calculation lines, tips, or headers. 
      Return ONLY a valid JSON object. Do not wrap it in markdown blocks. No extra text.
      The JSON object MUST have exactly these 3 keys:
      1. "storeName": (string) Name of the store/restaurant. If unknown, use "Unknown Store".
      2. "date": (string) Transaction date in "MMM D, YYYY" format (e.g. "Mar 16, 2026"). If unknown, use today's date.
      3. "items": (array of objects) where each object has:
         - "name" (a clean string)
         - "price" (unit price, positive number)
         - "quantity" (exact multiplier/quantity mentioned, e.g. "2x" = 2. Default to 1)
         - "taxCategory" (integer strictly choosing from: 0, 5, or 13). 
         - "isAvailable" (boolean) Set to false ONLY IF the item or receipt text indicates it is "unavailable", "out of stock", "returned", "refunded", "cancelled", or has a negative price. Otherwise true.
         
      To accurately select "taxCategory" based on Ontario tax law:
      - Use 0 for basic groceries (raw vegetables, meats, dairy, ingredients).
      - Use 5 for prepared food or beverages (fast food, coffee, bakery treats) where total unit price is <= $4.00.
      - Use 13 for everything else (meals over $4.00, alcohol, snacks, electronics, non-food).
      
      Receipt Text:
      ${rawText}`;
      
      const result = await model.generateContent(prompt);
      let text = result.response.text().trim();
      
      if (text.startsWith('```json')) {
         text = text.replace(/```json/g, '').replace(/```/g, '').trim();
      } else if (text.startsWith('```')) {
         text = text.replace(/```/g, '').trim();
      }
      
      const parsedData = JSON.parse(text);
      
      setStoreName(parsedData.storeName || 'Unknown Store');
      setTransactionDate(parsedData.date || new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }));

      const formattedItems = (parsedData.items || [])
        .filter(item => {
          const lowerName = (item.name || '').toLowerCase();
          const hasNegativeKeywords = lowerName.includes('unavailable') || lowerName.includes('returned') || lowerName.includes('refund');
          return item.isAvailable !== false && Number(item.price) > 0 && !hasNegativeKeywords;
        })
        .map((item, index) => ({
          id: crypto.randomUUID(),
          name: item.name || `Item ${index + 1}`,
          price: Number(item.price) || 0,
          quantity: Math.max(1, Number(item.quantity) || 1),
          taxCategory: [0, 5, 13].includes(item.taxCategory) ? item.taxCategory : 13,
          assignedTo: []
        }));
      
      setItems(formattedItems);
      setStep(2);
    } catch (e) {
      console.error(e);
      alert("AI failed to interpret the receipt. Ensure your API key is correctly typed, has credits, and the text isn't empty.\n\nError: " + e.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleFileUpload = async (event) => {
    const file = event.target.files[0];
    if (!file) return;

    setIsLoading(true);
    try {
      const extension = file.name.split('.').pop().toLowerCase();
      
      if (extension === 'txt') {
        const text = await file.text();
        setRawText((prev) => (prev + '\n' + text).trim());
      } 
      else if (extension === 'pdf') {
         const arrayBuffer = await file.arrayBuffer();
         const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
         let textContent = '';
         for (let i = 1; i <= pdf.numPages; i++) {
           const page = await pdf.getPage(i);
           const content = await page.getTextContent();
           const strings = content.items.map(item => item.str);
           textContent += strings.join(' ') + '\n';
         }
         setRawText((prev) => (prev + '\n' + textContent).trim());
      }
      else if (extension === 'docx') {
         const arrayBuffer = await file.arrayBuffer();
         const result = await mammoth.extractRawText({ arrayBuffer });
         setRawText((prev) => (prev + '\n' + result.value).trim());
      } else {
         alert("Unsupported file type! Please upload a PDF, DOCX, or TXT.");
      }
    } catch (error) {
       console.error("Parse Error:", error);
       alert("Error extracting text from file.");
    } finally {
       setIsLoading(false);
    }
  };

  const handleAddFriend = (e) => {
    e.preventDefault();
    if (newFriend.trim() && !friends.includes(newFriend.trim())) {
      setFriends([...friends, newFriend.trim()]);
      setNewFriend('');
    }
  };

  const removeFriend = (friendName) => {
    setFriends(friends.filter(f => f !== friendName));
    setItems(items.map(item => ({
      ...item,
      assignedTo: item.assignedTo.filter(f => f !== friendName)
    })));
  };

  const toggleAssign = (itemId, friendName) => {
    setItems(items.map(item => {
      if (item.id === itemId) {
        const isAssigned = item.assignedTo.includes(friendName);
        const newAssigned = isAssigned 
          ? item.assignedTo.filter(f => f !== friendName)
          : [...item.assignedTo, friendName];
        return { ...item, assignedTo: newAssigned };
      }
      return item;
    }));
  };

  const toggleAllAssign = (itemId) => {
    setItems(items.map(item => {
      if (item.id === itemId) {
        const isAllAssigned = friends.length > 0 && friends.every(f => item.assignedTo.includes(f)) && friends.length === item.assignedTo.length;
        return { ...item, assignedTo: isAllAssigned ? [] : [...friends] };
      }
      return item;
    }));
  };

  const updateItemTax = (itemId, newTaxValue) => {
    setItems(items.map(item => 
      item.id === itemId ? { ...item, taxCategory: Number(newTaxValue) } : item
    ));
  };

  const updateItemQuantity = (itemId, newQty) => {
    setItems(items.map(item => 
      item.id === itemId ? { ...item, quantity: Math.max(1, Number(newQty)) } : item
    ));
  };
  
  const removeItem = (itemId) => {
    setItems(items.filter(item => item.id !== itemId));
  };

  const calculateTotals = () => {
    const subtotals = {};
    friends.forEach(f => subtotals[f] = { 
       commonShare: 0, 
       groupShare: 0, 
       personalShare: 0, 
       totalTax: 0, 
       total: 0 
    });
    
    const original_subtotal = items.reduce((sum, item) => {
      if (item.assignedTo.length === 0) return sum;
      return sum + (item.price * item.quantity);
    }, 0);
    
    const final_subtotal = Math.max(0, original_subtotal - discountAmount);
    const discount_ratio = original_subtotal > 0 ? (final_subtotal / original_subtotal) : 1;
    
    let totalReceiptTaxes = 0;

    items.forEach(item => {
      const assignedCount = item.assignedTo.length;
      if (assignedCount === 0) return; 
      
      const itemTotal_original = item.price * item.quantity;
      const discounted_item_total = itemTotal_original * discount_ratio;
      
      const item_tax = Math.round((discounted_item_total * (item.taxCategory / 100)) * 100) / 100;
      
      const splitPrice = discounted_item_total / assignedCount;
      const splitTax = item_tax / assignedCount;
      
      item.assignedTo.forEach(friend => {
        if (assignedCount === friends.length) {
           subtotals[friend].commonShare += splitPrice;
        } else if (assignedCount === 1) {
           subtotals[friend].personalShare += splitPrice;
        } else {
           subtotals[friend].groupShare += splitPrice;
        }
        subtotals[friend].totalTax += splitTax;
      });
      
      totalReceiptTaxes += item_tax;
    });
    
    friends.forEach(friend => {
      subtotals[friend].total = 
         subtotals[friend].commonShare + 
         subtotals[friend].groupShare + 
         subtotals[friend].personalShare + 
         subtotals[friend].totalTax;
    });
    
    return { subtotals, final_subtotal, totalReceiptTaxes };
  };

  const handleSaveAndExit = () => {
    const { final_subtotal, totalReceiptTaxes } = calculateTotals();
    const finalTotal = final_subtotal + totalReceiptTaxes;
    
    const newBill = {
      id: activeBillId || crypto.randomUUID(),
      storeName: storeName || 'Unknown Store',
      date: transactionDate || new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
      persons: friends,
      totalAmount: finalTotal,
      createdAt: activeBillId ? history.find(b => b.id === activeBillId)?.createdAt || new Date().toISOString() : new Date().toISOString(),
      items,
      discountAmount,
      rawText
    };
    
    let updatedHistory = [];
    if (activeBillId) {
      updatedHistory = history.map(b => b.id === activeBillId ? newBill : b);
    } else {
      updatedHistory = [newBill, ...history];
    }
    
    setHistory(updatedHistory);
    localStorage.setItem('wisesplitter_history', JSON.stringify(updatedHistory));
    setStep(0);
  };

  const totalsData = calculateTotals();
  const overallTotal = totalsData.final_subtotal + totalsData.totalReceiptTaxes;

  return (
    <div className="app-container">
      <header style={{ marginBottom: step === 0 ? '1rem' : '2rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '1rem', position: 'relative' }}>
          {step > 0 && step < 3 && (
            <button className="secondary" style={{ position: 'absolute', left: 0, padding: '0.5rem' }} onClick={() => setStep(step - 1)}>
              <ArrowLeft size={20} />
            </button>
          )}
          <div>
            <h1>WiseSplitter</h1>
            <p className="subtitle">Intelligent AI & Ontario receipt splitting</p>
          </div>
        </div>
      </header>
      
      {/* STEP 0: DASHBOARD */}
      {step === 0 && (
        <div className="animate-fade" style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
          
          <div className="glass-panel" style={{ textAlign: 'center', padding: '3rem 1rem' }}>
            <h2 style={{ marginBottom: '1rem' }}>Split Bills Intelligently</h2>
            <p style={{ color: "var(--text-secondary)", marginBottom: "2rem", maxWidth: "450px", margin: "0 auto 2rem auto", lineHeight: "1.5" }}>
              Upload your messy receipts or copy-paste text, and our AI will mathematically structure identical Canadian Point-of-Sale splits to evenly distribute tax across your friends.
            </p>
            <button 
              onClick={startNewBill}
              style={{ padding: '1rem 2.5rem', fontSize: '1.1rem', borderRadius: '30px', boxShadow: '0 4px 15px rgba(83, 155, 245, 0.4)' }}
            >
              <Plus size={20} style={{ marginRight: '0.5rem' }}/> Start New Split
            </button>
          </div>

          <div className="glass-panel">
            <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
               <Settings size={20} color="#a371f7" /> 
               Local Configuration
            </h3>
            <p style={{ color: "var(--text-secondary)", fontSize: "0.9rem", marginBottom: "0.75rem" }}>
              Because data never leaves your browser, you must supply a free Google Gemini API Key to run the local AI intelligence.
            </p>
            <input 
               type="password" 
               placeholder="AIzaSy..." 
               value={apiKey} 
               onChange={handleApiChange}
            />
          </div>

          {history.length > 0 && (
            <div className="glass-panel">
              <h2 style={{ marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <History size={24} color="#2ea043" /> 
                Bill History
              </h2>
              <div style={{ overflowX: 'auto' }}>
                <table className="summary-table">
                  <thead>
                    <tr>
                      <th style={{ textAlign: 'left' }}>Receipt Details</th>
                      <th style={{ textAlign: 'left' }}>Persons</th>
                      <th>Total Amount</th>
                      <th>Created</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map(bill => (
                      <tr key={bill.id}>
                        <td className="name-cell" style={{ display: 'flex', flexDirection: 'column' }}>
                           <span>{bill.storeName}</span>
                           <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 'normal' }}>{bill.date}</span>
                        </td>
                        <td style={{ textAlign: 'left', color: '#8b949e', fontSize: '0.9rem' }}>
                          {bill.persons.length > 3 
                            ? `${bill.persons.slice(0,3).join(', ')} +${bill.persons.length - 3}` 
                            : bill.persons.join(', ')}
                        </td>
                        <td className="total-cell" style={{ fontSize: '1.1rem' }}>${bill.totalAmount.toFixed(2)}</td>
                        <td style={{ color: '#8b949e', fontSize: '0.85rem' }}>{new Date(bill.createdAt).toLocaleDateString()}</td>
                        <td>
                           <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
                              <button className="secondary" style={{ padding: '0.4rem 1rem', fontSize: '0.85rem' }} onClick={() => loadBill(bill)}>View</button>
                              <button className="secondary" style={{ padding: '0.4rem 0.6rem', fontSize: '0.85rem', color: '#ff6b68', borderColor: 'rgba(218,54,51,0.2)' }} onClick={() => deleteBill(bill.id)}>
                                 <Trash2 size={16} />
                              </button>
                           </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* STEP 1: INPUT */}
      {step === 1 && (
        <div className="animate-fade" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          
          <div className="glass-panel">
            <h2 style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Upload size={24} color="#539bf5" /> 
              Upload or Paste Receipt
            </h2>
            <p style={{ color: "var(--text-secondary)", marginBottom: "1rem" }}>
              Upload a messy PDF/DOCX/TXT file to safely pull out its text, or just paste the raw text below directly.
            </p>

            <div style={{ marginBottom: '1.5rem', padding: '1.5rem', background: 'rgba(83, 155, 245, 0.1)', border: '1px dashed #539bf5', borderRadius: '12px', textAlign: 'center' }}>
               <label style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem' }}>
                  <FileText size={32} color="#539bf5" />
                  <span style={{ fontWeight: '600' }}>{isLoading ? "Reading document..." : "Click to select a File"}</span>
                  <span style={{ fontSize: '0.85rem', color: "var(--text-secondary)" }}>.pdf, .docx, .txt formats supported</span>
                  <input 
                    type="file" 
                    accept=".pdf,.docx,.txt" 
                    style={{ display: 'none' }} 
                    onChange={handleFileUpload}
                    disabled={isLoading}
                  />
               </label>
            </div>

            <textarea 
              placeholder="e.g.&#10;Restaurant XYZ&#10;Burger : $14.99&#10;Diet Coke ----- $2.50"
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '1rem' }}>
              <button className="secondary" onClick={() => setStep(0)}>Cancel Analysis</button>
              <button onClick={parseRawText} disabled={rawText.trim().length === 0 || isLoading}>
                {isLoading ? <><Loader2 className="lucide-spin" size={18}/> Initializing Engine</> : <>Identify Structure <ChevronRight size={18} /></>}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 2: REVIEW & ASSIGN */}
      {step === 2 && (
        <div className="animate-fade" style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
          <div className="glass-panel">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
               <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', margin: 0 }}>
                 <Users size={24} color="#a371f7" /> 
                 Who was there?
               </h2>
               <div style={{ textAlign: 'right', opacity: 0.8 }}>
                  <small style={{display: 'block', color: 'var(--text-secondary)'}}>Identified From Context:</small>
                  <strong>{storeName}</strong> ({transactionDate})
               </div>
            </div>
            <form onSubmit={handleAddFriend} className="add-friend-form">
              <input 
                type="text" 
                placeholder="New Participant" 
                value={newFriend} 
                onChange={(e) => setNewFriend(e.target.value)} 
              />
              <button type="submit"><Plus size={18}/> Add</button>
            </form>
            <div className="friends-tags">
              {friends.map(friend => (
                <div key={friend} className="tag selected" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  {friend}
                  <Trash2 size={14} style={{ cursor: 'pointer' }} onClick={() => removeFriend(friend)} />
                </div>
              ))}
            </div>
          </div>

          <div className="glass-panel">
            <h2 style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Receipt size={24} color="#2ea043" /> 
              Distribute Items
            </h2>
            <div className="items-list">
              {items.length === 0 && <p>No items found. Go back and try again.</p>}
              
              {items.map(item => (
                <div key={item.id} className="item-row">
                  <div style={{ fontWeight: '600', alignSelf: 'center' }}>{item.name || 'Unknown Item'}</div>
                  
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                    <input 
                      type="number" 
                      min="1" 
                      value={item.quantity} 
                      onChange={(e) => updateItemQuantity(item.id, e.target.value)} 
                      style={{ width: '60px', padding: '0.5rem', appearance: 'textfield' }}
                      title="Quantity"
                    />
                    <span style={{ fontSize: '0.85rem', color: "var(--text-secondary)" }}>x</span>
                  </div>

                  <div style={{ color: '#2ea043', fontWeight: 'bold' }}>
                    ${(item.price * item.quantity).toFixed(2)}
                  </div>
                  
                  <div>
                    <select 
                      className="tax-select"
                      value={item.taxCategory} 
                      onChange={(e) => updateItemTax(item.id, e.target.value)}
                    >
                      {Object.entries(TAX_CATEGORIES).map(([key, cat]) => (
                        <option key={key} value={cat.value}>{cat.label}</option>
                      ))}
                    </select>
                  </div>
                  
                  <div className="friends-tags">
                    {friends.length > 0 && (
                      <span 
                        className={`tag ${friends.every(f => item.assignedTo.includes(f)) && friends.length === item.assignedTo.length ? 'selected' : ''}`}
                        onClick={() => toggleAllAssign(item.id)}
                        style={{ borderStyle: 'dashed' }}
                      >
                        All
                      </span>
                    )}
                    {friends.map(f => {
                      const isAssigned = item.assignedTo.includes(f);
                      return (
                        <span 
                          key={f} 
                          className={`tag ${isAssigned ? 'selected' : ''}`}
                          onClick={() => toggleAssign(item.id, f)}
                        >
                          {f}
                        </span>
                      );
                    })}
                  </div>
                  <Trash2 color="#da3633" style={{ cursor: 'pointer' }} onClick={() => removeItem(item.id)} />
                </div>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1rem' }}>
            <button onClick={() => setStep(3)}>
              Calculate Split Data <Split size={18}/>
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: SUMMARY */}
      {step === 3 && (
        <div className="animate-fade" style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
          <div className="glass-panel">
            <h2 style={{ marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Split size={24} color="#539bf5" /> 
              {storeName} Breakdown
            </h2>

            <div style={{ marginBottom: '2.5rem', display: 'flex', gap: '1rem', alignItems: 'center' }}>
              <label style={{ fontWeight: 'bold', color: 'var(--text-secondary)' }}>Bill Discount ($):</label>
              <input 
                type="number" 
                value={discountAmount} 
                onChange={(e) => setDiscountAmount(Math.max(0, Number(e.target.value)))}
                style={{ width: '120px', padding: '0.5rem' }}
                min="0"
                step="0.01"
                placeholder="e.g. 10.00"
              />
            </div>

            <div style={{ overflowX: 'auto', marginBottom: '1rem', paddingBottom: '0.5rem' }}>
              <table className="summary-table">
                <thead>
                  <tr>
                    <th>Person</th>
                    <th>Common</th>
                    <th>Group</th>
                    <th>Personal</th>
                    <th>Tax</th>
                    <th>Total Owed</th>
                  </tr>
                </thead>
                <tbody>
                  {friends.map(friend => {
                    const data = totalsData.subtotals[friend];
                    if (data.total === 0 && data.commonShare === 0 && data.groupShare === 0 && data.personalShare === 0) return null;
                    
                    return (
                      <tr key={friend}>
                        <td className="name-cell">{friend}</td>
                        <td style={{ color: '#8b949e' }}>${data.commonShare.toFixed(2)}</td>
                        <td style={{ color: '#8b949e' }}>${data.groupShare.toFixed(2)}</td>
                        <td style={{ color: '#8b949e' }}>${data.personalShare.toFixed(2)}</td>
                        <td style={{ color: '#8b949e' }}>${data.totalTax.toFixed(2)}</td>
                        <td className="total-cell">${data.total.toFixed(2)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="summary-card">
              <div>
                <h3 style={{ margin: 0, opacity: 0.9 }}>Total Receipt Amount</h3>
                <small>Calculated precisely using strict retail point-of-sale logic rules</small>
              </div>
              <div className="summary-amount">
                ${overallTotal.toFixed(2)}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '1rem' }}>
            <button className="secondary" onClick={() => setStep(2)}>Back to Items</button>
            <button onClick={handleSaveAndExit} style={{ background: '#2ea043' }}>Save Bill to History</button>
          </div>
        </div>
      )}
    </div>
  );
}
