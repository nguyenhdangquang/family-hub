"use client";

import { useState, useEffect } from "react";
import {
  Wallet,
  ArrowUpRight,
  ArrowDownRight,
  DollarSign,
  TrendingDown,
  TrendingUp,
  Receipt,
  Plus,
  ChevronLeft,
  ChevronRight,
  Calendar,
  PiggyBank,
  Minus
} from "lucide-react";
import { Button, Card } from "@/components/ui";
import { cn, formatCurrency, formatAmountInput, parseAmount } from "@/lib/utils";

// Firebase imports
import { collection, onSnapshot, doc, setDoc, deleteDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

export default function HomeApp() {
  // Initialization State
  const [isLoaded, setIsLoaded] = useState(false);

  // Time Selection State
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth());
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());

  // Finance State
  const [transactions, setTransactions] = useState([]);
  const [isAddTransactionOpen, setIsAddTransactionOpen] = useState(false);
  const [newTransaction, setNewTransaction] = useState({
    type: "expense",
    amount: "",
    date: new Date().toISOString().split("T")[0],
    note: ""
  });

  // Load from Firebase
  useEffect(() => {
    // Real-time listener for the finance_transactions collection
    const unsubscribe = onSnapshot(collection(db, "finance_transactions"), (snapshot) => {
      const fetchedTransactions = snapshot.docs.map(doc => doc.data());
      // Sort them by descending date automatically
      setTransactions(fetchedTransactions.sort((a,b) => new Date(b.date) - new Date(a.date)));
      setIsLoaded(true);
    });

    // Cleanup subscription on unmount
    return () => unsubscribe();
  }, []);

  // --- Migration Handler ---
  const handleMigrateOldData = async () => {
    const savedTransactions = localStorage.getItem("family-transactions");
    if (!savedTransactions) {
      alert("No old local data found!");
      return;
    }

    try {
      const parsed = JSON.parse(savedTransactions);
      let count = 0;
      for (const t of parsed) {
        // Upload to Firebase
        await setDoc(doc(db, "finance_transactions", t.id.toString()), t);
        count++;
      }
      alert(`Successfully backed up ${count} old transactions into your Firebase Cloud!`);
      // Clear localStorage so we don't accidentally migrate again
      localStorage.removeItem("family-transactions");
    } catch (error) {
      console.error("Migration failed:", error);
      alert("Uh oh! Failed to migrate local data.");
    }
  };

  // --- Date Handlers ---
  const handlePrevMonth = () => {
    if (selectedMonth === 0) {
      setSelectedMonth(11);
      setSelectedYear(selectedYear - 1);
    } else {
      setSelectedMonth(selectedMonth - 1);
    }
  };

  const handleNextMonth = () => {
    if (selectedMonth === 11) {
      setSelectedMonth(0);
      setSelectedYear(selectedYear + 1);
    } else {
      setSelectedMonth(selectedMonth + 1);
    }
  };

  const handleJumpToToday = () => {
    setSelectedMonth(new Date().getMonth());
    setSelectedYear(new Date().getFullYear());
  };

  // --- Finance Handlers ---
  const handleAddTransaction = async (e) => {
    e.preventDefault();
    const parsedAmount = parseAmount(newTransaction.amount);
    if (!parsedAmount || isNaN(parsedAmount)) return;

    const uniqueId = Date.now().toString();
    const t = {
      ...newTransaction,
      id: uniqueId,
      amount: parsedAmount
    };

    // Push to Firebase directly
    try {
      await setDoc(doc(db, "finance_transactions", uniqueId), t);
      
      setNewTransaction({
        ...newTransaction,
        amount: "",
        note: ""
      });
      setIsAddTransactionOpen(false);
    } catch (error) {
      console.error("Error saving to Firebase:", error);
      alert("Failed to save transaction. Did you install firebase? (npm install firebase)");
    }
  };

  const deleteTransaction = async (id) => {
    try {
      if (confirm("Are you sure you want to delete this record?")) {
        await deleteDoc(doc(db, "finance_transactions", id.toString()));
      }
    } catch (error) {
      console.error("Error deleting document: ", error);
    }
  };

  // Derived Finance Data for the currently selected month/year
  const filteredTransactions = transactions.filter(t => {
    const [yearStr, monthStr] = t.date.split('-');
    if (!yearStr || !monthStr) return false;
    
    const tYear = parseInt(yearStr, 10);
    const tMonth = parseInt(monthStr, 10) - 1; // 0-indexed month
    
    return tYear === selectedYear && tMonth === selectedMonth;
  });

  const totalIncome = filteredTransactions.filter(t => t.type === "income").reduce((acc, t) => acc + t.amount, 0);
  const totalExpenses = filteredTransactions.filter(t => t.type === "expense").reduce((acc, t) => acc + t.amount, 0);
  const totalSavings = filteredTransactions.filter(t => t.type === "savings").reduce((acc, t) => acc + t.amount, 0);
  const balance = totalIncome - totalExpenses;

  // Global All-Time Data
  const allTimeIncome = transactions.filter(t => t.type === "income").reduce((acc, t) => acc + t.amount, 0);
  const allTimeExpenses = transactions.filter(t => t.type === "expense").reduce((acc, t) => acc + t.amount, 0);
  const allTimeSavings = transactions.filter(t => t.type === "savings").reduce((acc, t) => acc + t.amount, 0);

  // All-Time Savings Bank (deposits minus withdrawals)
  const allTimeSavingsDeposits = transactions.filter(t => t.type === "savings").reduce((acc, t) => acc + t.amount, 0);
  const allTimeSavingsWithdrawals = transactions.filter(t => t.type === "savings_out").reduce((acc, t) => acc + t.amount, 0);
  const allTimeSavingsNet = allTimeSavingsDeposits - allTimeSavingsWithdrawals;

  if (!isLoaded) return null;

  const isCurrentMonth = selectedMonth === new Date().getMonth() && selectedYear === new Date().getFullYear();

  return (
    <div className="min-h-screen bg-background pb-12 font-sans transition-colors duration-300">
      {/* Header */}
      <header className="sticky top-0 z-10 glass border-b border-border/50 px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <div className="w-10 h-10 rounded-full flex items-center justify-center transition-colors bg-emerald-500/10 text-emerald-600">
                <Wallet className="w-6 h-6" />
              </div>
              <h1 className="text-xl font-bold tracking-tight">Family Finance</h1>
            </div>
            
            {/* Global All-Time Header Stats */}
            <div className="hidden md:flex items-center gap-4 pl-4 border-l border-border/50 ml-2">
               <div className="flex flex-col">
                 <span className="text-secondary font-bold uppercase tracking-widest text-[9px] mb-0.5">All-Time Income</span>
                 <span className="text-emerald-600 font-black text-sm">+${formatCurrency(allTimeIncome)}</span>
               </div>
               <div className="flex flex-col">
                 <span className="text-secondary font-bold uppercase tracking-widest text-[9px] mb-0.5">All-Time Expenses</span>
                 <span className="text-red-500 font-black text-sm">-${formatCurrency(allTimeExpenses)}</span>
               </div>
               <div className="flex flex-col">
                 <span className="text-secondary font-bold uppercase tracking-widest text-[9px] mb-0.5">All-Time Savings</span>
                 <span className="text-indigo-600 font-black text-sm">${formatCurrency(allTimeSavings)}</span>
               </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {typeof window !== 'undefined' && localStorage.getItem("family-transactions") && (
              <Button variant="outline" size="sm" onClick={handleMigrateOldData} className="text-secondary border-secondary">
                Migrate Old Data
              </Button>
            )}
            <Button variant="primary" size="sm" icon={Plus} onClick={() => setIsAddTransactionOpen(true)} className="bg-emerald-600 hover:bg-emerald-700">
              Add Record
            </Button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="max-w-7xl mx-auto px-6 py-6 animate-in fade-in slide-in-from-bottom-4 duration-500 space-y-6">
        
        {/* Month / Year Selector */}
        <div className="flex flex-col items-center gap-2">
          <div className="flex items-center justify-between bg-white border border-border p-1.5 rounded-full shadow-sm w-full max-w-[280px]">
            <button onClick={handlePrevMonth} className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-muted text-secondary hover:text-foreground transition-colors">
              <ChevronLeft className="w-5 h-5"/>
            </button>
            <div className="flex flex-col items-center justify-center flex-1">
              <span className="font-black text-lg text-foreground tracking-tight leading-none">
                {MONTH_NAMES[selectedMonth]}
              </span>
              <span className="text-xs font-bold text-emerald-600 tracking-widest uppercase">
                {selectedYear}
              </span>
            </div>
            <button onClick={handleNextMonth} className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-muted text-secondary hover:text-foreground transition-colors">
              <ChevronRight className="w-5 h-5"/>
            </button>
          </div>
          
          {/* Jump to Today indicator */}
          <button 
            onClick={handleJumpToToday}
            className={cn(
              "text-xs font-bold flex items-center gap-1 transition-all h-6",
              isCurrentMonth ? "opacity-0 pointer-events-none translate-y-2" : "opacity-100 text-emerald-600 hover:underline translate-y-0"
            )}
          >
            <Calendar className="w-3 h-3"/> Return to Current Month
          </button>
        </div>

        <div className="lg:grid lg:grid-cols-12 lg:gap-10 lg:items-start mt-6">
           <div className="lg:col-span-5 space-y-6 lg:sticky lg:top-24">
              {/* Dashboard Cards */}
              <Card className="bg-gradient-to-br from-emerald-600 to-teal-800 text-white border-none shadow-xl relative overflow-hidden mt-2">
                <div className="absolute top-0 right-0 p-4 opacity-10">
                  <DollarSign className="w-32 h-32" />
                </div>
                <div className="relative z-10 flex flex-col gap-4">
                  <div>
                    <p className="text-emerald-100 font-medium text-sm">Monthly Net Balance</p>
                    <h2 className="text-4xl font-black mt-1">
                       {balance < 0 ? "-" : ""}${formatCurrency(Math.abs(balance))}
                    </h2>
                  </div>
                  <div className="flex items-center gap-6 pt-4 border-t border-emerald-500/30">
                     <div>
                       <p className="text-emerald-200 text-xs flex items-center gap-1"><ArrowUpRight className="w-3 h-3 text-emerald-300"/> Income</p>
                       <p className="font-bold text-lg">${formatCurrency(totalIncome)}</p>
                     </div>
                     <div>
                       <p className="text-emerald-200 text-xs flex items-center gap-1"><ArrowDownRight className="w-3 h-3 text-red-300"/> Expenses</p>
                       <p className="font-bold text-lg">${formatCurrency(totalExpenses)}</p>
                     </div>
                  </div>
                </div>
              </Card>

              {/* Savings Card */}
              <Card className="bg-gradient-to-br from-indigo-600 to-purple-800 text-white border-none shadow-xl relative overflow-hidden mt-6">
                <div className="absolute top-0 right-0 p-4 opacity-10">
                  <PiggyBank className="w-32 h-32" />
                </div>
                <div className="relative z-10 flex flex-col gap-4">
                  <div>
                    <p className="text-indigo-200 font-medium text-sm uppercase tracking-wider">Family Savings Bank</p>
                    <h2 className="text-4xl font-black mt-2">
                       ${formatCurrency(allTimeSavingsNet)}
                    </h2>
                    <p className="text-indigo-300 text-xs mt-1">All-time net balance</p>
                  </div>
                  <div className="flex items-center gap-6 pt-3 border-t border-indigo-500/30">
                    <div>
                      <p className="text-indigo-200 text-xs flex items-center gap-1"><ArrowUpRight className="w-3 h-3 text-indigo-300"/> Deposited</p>
                      <p className="font-bold text-lg">${formatCurrency(allTimeSavingsDeposits)}</p>
                    </div>
                    <div>
                      <p className="text-indigo-200 text-xs flex items-center gap-1"><ArrowDownRight className="w-3 h-3 text-red-300"/> Withdrawn</p>
                      <p className="font-bold text-lg">${formatCurrency(allTimeSavingsWithdrawals)}</p>
                    </div>
                  </div>
                </div>
              </Card>
           </div>
           
           <div className="lg:col-span-7 space-y-4 mt-8 lg:mt-0">
              <div className="flex items-center justify-between pt-2">
                 <h2 className="text-xl font-bold">Records ({MONTH_NAMES[selectedMonth]})</h2>
                 <span className="text-xs text-secondary font-bold uppercase tracking-widest bg-muted px-3 py-1 rounded-full">{filteredTransactions.length}</span>
              </div>

              <div className="grid gap-3">
                {filteredTransactions.length === 0 ? (
                  <Card className="flex flex-col gap-4 text-center py-10 px-6 border-dashed bg-transparent">
                    <div className="w-12 h-12 bg-emerald-50 rounded-full flex items-center justify-center text-emerald-500 mx-auto">
                      <Receipt className="w-6 h-6" />
                    </div>
                    <h3 className="font-bold text-foreground">No Transactions</h3>
                    <p className="text-secondary text-sm">You haven't recorded any income or expenses for {MONTH_NAMES[selectedMonth]} {selectedYear}.</p>
                  </Card>
                ) : (
                  filteredTransactions.map((t) => (
                    <Card key={t.id} className="flex items-center justify-between group hover:border-emerald-500/30 transition-all p-4">
                      <div className="flex items-center gap-4">
                        <div className={cn(
                          "w-10 h-10 rounded-full flex items-center justify-center shrink-0",
                          t.type === "income" ? "bg-emerald-100 text-emerald-600" : 
                          t.type === "savings" ? "bg-indigo-100 text-indigo-600" :
                          t.type === "savings_out" ? "bg-purple-100 text-purple-600" :
                          "bg-red-100 text-red-600"
                        )}>
                          {t.type === "income" ? <TrendingUp className="w-5 h-5" /> : 
                           t.type === "savings" ? <PiggyBank className="w-5 h-5" /> :
                           t.type === "savings_out" ? <Minus className="w-5 h-5" /> :
                           <TrendingDown className="w-5 h-5"/>}
                        </div>
                        <div>
                          <h4 className="font-bold text-foreground">{t.note || t.category || "Transaction"}</h4>
                          <div className="flex items-center gap-2">
                             <span className="text-xs text-secondary">{new Date(t.date).toLocaleDateString(undefined, {month:'short', day:'numeric'})}</span>
                             {t.category && t.note && <span className="text-[10px] bg-muted px-2 py-0.5 rounded-full text-secondary max-w-[120px] truncate">{t.category}</span>}
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-col items-end">
                         <span className={cn(
                           "font-black text-lg",
                           t.type === "income" ? "text-emerald-600" : 
                           t.type === "savings" ? "text-indigo-600" :
                           t.type === "savings_out" ? "text-purple-600" :
                           "text-foreground"
                         )}>
                           {t.type === "income" ? "+" : "-"}${formatCurrency(t.amount)}
                         </span>
                         <button onClick={() => deleteTransaction(t.id)} className="text-[10px] text-red-400 opacity-0 group-hover:opacity-100 transition-opacity uppercase font-bold hover:underline">
                           Delete
                         </button>
                      </div>
                    </Card>
                  ))
                )}
              </div>
           </div>
        </div>

      </main>

      {/* Finance: Add Transaction Modal */}
      {isAddTransactionOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
           <Card className="w-full max-w-md shadow-2xl animate-in zoom-in-95 duration-200 border-emerald-500/20 delay-150">
             <h2 className="text-xl font-bold mb-4 flex items-center gap-2">
                <Wallet className="w-5 h-5 text-emerald-500" />
                New Transaction
             </h2>

             {/* Type Selector Menu */}
             <div className="flex flex-wrap p-1 bg-muted rounded-xl mb-4 gap-1">
                <button
                  type="button"
                  onClick={() => setNewTransaction({...newTransaction, type: "expense"})}
                  className={cn("flex-1 py-1.5 text-sm font-bold rounded-lg transition-all flex justify-center items-center gap-1", newTransaction.type === "expense" ? "bg-background text-red-600 shadow-sm" : "text-secondary hover:text-foreground")}
                >
                   <ArrowDownRight className="w-4 h-4"/> Expense
                </button>
                <button
                  type="button"
                  onClick={() => setNewTransaction({...newTransaction, type: "income"})}
                  className={cn("flex-1 py-1.5 text-sm font-bold rounded-lg transition-all flex justify-center items-center gap-1", newTransaction.type === "income" ? "bg-background text-emerald-600 shadow-sm" : "text-secondary hover:text-foreground")}
                >
                   <ArrowUpRight className="w-4 h-4"/> Income
                </button>
                <button
                  type="button"
                  onClick={() => setNewTransaction({...newTransaction, type: "savings"})}
                  className={cn("flex-1 py-1.5 text-sm font-bold rounded-lg transition-all flex justify-center items-center gap-1", newTransaction.type === "savings" ? "bg-background text-indigo-600 shadow-sm" : "text-secondary hover:text-foreground")}
                >
                   <PiggyBank className="w-4 h-4"/> Deposit
                </button>
                <button
                  type="button"
                  onClick={() => setNewTransaction({...newTransaction, type: "savings_out"})}
                  className={cn("flex-1 py-1.5 text-sm font-bold rounded-lg transition-all flex justify-center items-center gap-1", newTransaction.type === "savings_out" ? "bg-background text-purple-600 shadow-sm" : "text-secondary hover:text-foreground")}
                >
                   <Minus className="w-4 h-4"/> Withdraw
                </button>
             </div>

             <form onSubmit={handleAddTransaction} className="space-y-4">
                <div>
                   <label className="text-sm font-medium mb-1 block">Amount ($)</label>
                   <div className="relative">
                     <div className="absolute left-4 top-1/2 -translate-y-1/2 text-secondary font-bold">$</div>
                     <input
                       type="text"
                       inputMode="decimal"
                       autoFocus
                       required
                       className={cn(
                          "w-full pl-8 pr-4 py-3 rounded-xl border border-border bg-background focus:outline-none focus:ring-2 transition-all font-bold text-lg",
                          newTransaction.type === "income" ? "focus:ring-emerald-500/30" : 
                          newTransaction.type === "savings" ? "focus:ring-indigo-500/30" :
                          newTransaction.type === "savings_out" ? "focus:ring-purple-500/30" :
                          "focus:ring-red-500/30"
                        )}
                       placeholder="0.00"
                       value={newTransaction.amount}
                       onChange={(e) => setNewTransaction({ ...newTransaction, amount: formatAmountInput(e.target.value) })}
                     />
                   </div>
                </div>
                <div className="space-y-4">
                   <div>
                      <label className="text-sm font-medium mb-1 block">Purpose / Note</label>
                      <input
                        type="text"
                        required
                        className={cn(
                          "w-full px-4 py-2 rounded-xl border border-border bg-background focus:outline-none focus:ring-2 transition-all font-medium",
                          newTransaction.type === "income" ? "focus:ring-emerald-500/30" : 
                          newTransaction.type === "savings" ? "focus:ring-indigo-500/30" :
                          newTransaction.type === "savings_out" ? "focus:ring-purple-500/30" :
                          "focus:ring-red-500/30"
                        )}
                        placeholder={newTransaction.type === "savings" ? "Vacation Fund, College, etc." : newTransaction.type === "savings_out" ? "Medical, Emergency, etc." : "Trader Joe's, Electricity Bill, etc."}
                        value={newTransaction.note}
                        onChange={(e) => setNewTransaction({ ...newTransaction, note: e.target.value })}
                      />
                   </div>
                   <div>
                      <label className="text-sm font-medium mb-1 block">Date</label>
                      <input
                        type="date"
                        required
                        className={cn(
                          "w-full px-4 py-2 rounded-xl border border-border bg-background focus:outline-none focus:ring-2 transition-all font-medium",
                          newTransaction.type === "income" ? "focus:ring-emerald-500/30" : 
                          newTransaction.type === "savings" ? "focus:ring-indigo-500/30" :
                          newTransaction.type === "savings_out" ? "focus:ring-purple-500/30" :
                          "focus:ring-red-500/30"
                        )}
                        value={newTransaction.date}
                        onChange={(e) => setNewTransaction({ ...newTransaction, date: e.target.value })}
                      />
                   </div>
                </div>
                <div className="flex gap-3 pt-2">
                   <Button type="button" variant="outline" className="flex-1" onClick={() => setIsAddTransactionOpen(false)}>Cancel</Button>
                   <Button type="submit" variant="primary" className={cn(
                     "flex-1",
                     newTransaction.type === "income" ? "bg-emerald-600 hover:bg-emerald-700" : 
                     newTransaction.type === "savings" ? "bg-indigo-600 hover:bg-indigo-700" :
                     newTransaction.type === "savings_out" ? "bg-purple-600 hover:bg-purple-700" :
                     "bg-red-600 hover:bg-red-700"
                   )}>
                     Save Record
                   </Button>
                </div>
             </form>
           </Card>
        </div>
      )}
    </div>
  );
}
