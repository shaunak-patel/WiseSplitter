import React, { useState } from 'react';
import { Upload, Users, Receipt, Split, Plus, Trash2, Tag, ChevronRight, FileText, Settings, Loader2 } from 'lucide-react';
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
  const [step, setStep] = useState(1);
  const [rawText, setRawText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  
  const [apiKey, setApiKey] = useState(() => localStorage.getItem('gemini_api_key') || '');
  const [items, setItems] = useState([]);
  const [friends, setFriends] = useState(['Me']);
  const [newFriend, setNewFriend] = useState('');
  
  // New State for receipt discount logic
  const [discountAmount, setDiscountAmount] = useState(0);

  const handleApiChange = (e) => {
    setApiKey(e.target.value);
    localStorage.setItem('gemini_api_key', e.target.value);
  };

  // AI-powered parser to extract prices regardless of the unstructured string layout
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
      
      const prompt = `You are a receipt parsing assistant. Extract every single purchased line item from the following unstructured receipt text. 
      CRITICAL RULE: Completely ignore and omit any items that are marked as "unavailable", "returned", "refunded", or have negative prices. Ignore any subtotals, tax calculation lines, tips, or headers. 
      Return ONLY a valid JSON array of objects. Do not wrap it in markdown blocks. No extra text.
      Each object must have exactly four keys: 
      1. "name" (a clean string without garbage characters)
      2. "price" (unit price, positive number)
      3. "quantity" (exact multiplier/quantity mentioned, e.g. "2x" = 2. Default to 1)
      4. "taxCategory" (integer strictly choosing from: 0, 5, or 13). 
      To accurately select "taxCategory" based on Ontario tax law:
      - Use 0 for basic groceries (raw vegetables, meats, dairy, ingredients).
      - Use 5 for prepared food or beverages (fast food, coffee, bakery treats) where the total unit price is exactly $4.00 or less.
      - Use 13 for everything else (prepared meals/food over $4.00, alcohol, snacks, electronics, non-food goods).
      
      Receipt Text:
      ${rawText}`;
      
      const result = await model.generateContent(prompt);
      let text = result.response.text().trim();
      
      // Safety checks in case AI returns markdown wrapper despite JSON mime type config
      if (text.startsWith('```json')) {
         text = text.replace(/```json/g, '').replace(/```/g, '').trim();
      } else if (text.startsWith('```')) {
         text = text.replace(/```/g, '').trim();
      }
      
      const parsedArray = JSON.parse(text);
      
      const formattedItems = parsedArray.map((item, index) => ({
        id: crypto.randomUUID(),
        name: item.name || `Item ${index + 1}`,
        price: Number(item.price) || 0,
        quantity: Math.max(1, Number(item.quantity) || 1), // Default quantity to 1
        taxCategory: [0, 5, 13].includes(item.taxCategory) ? item.taxCategory : 13, // Dynamically selected by AI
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
    
    // Step 1: Compute true discount ratio
    const original_subtotal = items.reduce((sum, item) => {
      if (item.assignedTo.length === 0) return sum;
      return sum + (item.price * item.quantity);
    }, 0);
    
    const final_subtotal = Math.max(0, original_subtotal - discountAmount);
    const discount_ratio = original_subtotal > 0 ? (final_subtotal / original_subtotal) : 1;
    
    let totalReceiptTaxes = 0;

    // Step 2 & 3: Process items and apply tax per retail rules
    items.forEach(item => {
      const assignedCount = item.assignedTo.length;
      if (assignedCount === 0) return; 
      
      const itemTotal_original = item.price * item.quantity;
      const discounted_item_total = itemTotal_original * discount_ratio;
      
      // Strictly round the item tax to 2 decimals mathematically BEFORE splitting
      const item_tax = Math.round((discounted_item_total * (item.taxCategory / 100)) * 100) / 100;
      
      const splitPrice = discounted_item_total / assignedCount;
      const splitTax = item_tax / assignedCount;
      
      item.assignedTo.forEach(friend => {
        // Classify the accurate split shares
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
    
    // Step 4: Finalize user's complete breakdown
    friends.forEach(friend => {
      subtotals[friend].total = 
         subtotals[friend].commonShare + 
         subtotals[friend].groupShare + 
         subtotals[friend].personalShare + 
         subtotals[friend].totalTax;
    });
    
    return { subtotals, final_subtotal, totalReceiptTaxes };
  };

  const { subtotals, final_subtotal, totalReceiptTaxes } = calculateTotals();
  const overallTotal = final_subtotal + totalReceiptTaxes;

  return (
    <div className="app-container">
      <header>
        <h1>WiseSplitter</h1>
        <p className="subtitle">Intelligent AI & Ontario receipt splitting</p>
      </header>
      
      {/* STEP 1: INPUT */}
      {step === 1 && (
        <div className="animate-fade" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          
          <div className="glass-panel">
            <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
               <Settings size={20} color="#a371f7" /> 
               AI Configuration
            </h3>
            <p style={{ color: "var(--text-secondary)", fontSize: "0.9rem", marginBottom: "0.75rem" }}>
              Enter your free Google Gemini API Key. Since we parse all file formats, the AI is required to reliably identify messy receipt line items locally!
            </p>
            <input 
               type="password" 
               placeholder="AIzaSy..." 
               value={apiKey} 
               onChange={handleApiChange}
            />
          </div>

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
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1rem' }}>
              <button onClick={parseRawText} disabled={rawText.trim().length === 0 || isLoading}>
                {isLoading ? <><Loader2 className="lucide-spin" size={18}/> Extracting Items</> : <>Identify With AI <ChevronRight size={18} /></>}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 2: REVIEW & ASSIGN */}
      {step === 2 && (
        <div className="animate-fade" style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
          {/* Friends List */}
          <div className="glass-panel">
            <h2 style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Users size={24} color="#a371f7" /> 
              Who was there?
            </h2>
            <form onSubmit={handleAddFriend} className="add-friend-form">
              <input 
                type="text" 
                placeholder="Friend's Name" 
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

          {/* Items & Assignment */}
          <div className="glass-panel">
            <h2 style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Receipt size={24} color="#2ea043" /> 
              Review & Assign
            </h2>
            <div className="items-list">
              {items.length === 0 && <p>No items found. Go back and try again.</p>}
              
              {items.map(item => (
                <div key={item.id} className="item-row">
                  <div style={{ fontWeight: '600', alignSelf: 'center' }}>{item.name || 'Unknown Item'}</div>
                  
                  {/* Quantity and Price */}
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
                  
                  {/* Tax Category */}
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
                  
                  {/* Assignments */}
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

          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '1rem' }}>
            <button className="secondary" onClick={() => setStep(1)}>Back</button>
            <button onClick={() => setStep(3)}>
              Calculate Split <Split size={18}/>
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
              Final Breakdown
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
                    const data = subtotals[friend];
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

          <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
            <button className="secondary" onClick={() => setStep(2)}>Back to Items</button>
          </div>
        </div>
      )}
    </div>
  );
}
