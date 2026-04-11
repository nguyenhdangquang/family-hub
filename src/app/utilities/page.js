"use client";

import { useState, useEffect } from "react";
import { Zap, Droplets, Home as HomeIcon, ChevronLeft, ChevronRight, Calendar, Save, Calculator, Wifi, Trash2 } from "lucide-react";
import { Card, Button } from "@/components/ui";
import { cn, formatCurrency, formatAmountInput, parseAmount } from "@/lib/utils";

// Firebase imports
import { collection, onSnapshot, doc, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

const ROOM_COUNT = 4;
const DEFAULT_ROOM_CONFIG = Array.from({ length: ROOM_COUNT }, () => ({ 
  elecPrev: "", elecCurr: "", 
  waterPrev: "", waterCurr: "", 
  extra: "", internet: "", trash: "" 
}));

export default function UtilitiesPage() {
  const [isLoaded, setIsLoaded] = useState(false);

  // Time Selection State
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth());
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());

  // Data State
  const [records, setRecords] = useState([]);
  
  // Input State
  const [globalElectricity, setGlobalElectricity] = useState("");
  const [globalWater, setGlobalWater] = useState("");
  const [globalInternet, setGlobalInternet] = useState("");
  const [globalTrash, setGlobalTrash] = useState("");
  const [roomConfigs, setRoomConfigs] = useState(DEFAULT_ROOM_CONFIG);

  // Load from Firebase Realtime Database (Firestore)
  useEffect(() => {
    const unsubscribe = onSnapshot(collection(db, "utility_months"), (snapshot) => {
      const fetchedRecords = snapshot.docs.map(doc => doc.data());
      setRecords(fetchedRecords);
      setIsLoaded(true);
    }, (error) => {
      console.error("Firebase fetch error:", error);
      setIsLoaded(true);
    });

    return () => unsubscribe();
  }, []);

  // Sync inputs with currently selected month's record
  useEffect(() => {
    if (!isLoaded) return;
    const rec = records.find(r => r.year === selectedYear && r.month === selectedMonth);
    if (rec) {
      setGlobalElectricity(rec.globalElectricity > 0 ? rec.globalElectricity.toString() : "");
      setGlobalWater(rec.globalWater > 0 ? rec.globalWater.toString() : "");
      setGlobalInternet(rec.globalInternet || "");
      setGlobalTrash(rec.globalTrash || "");
      setRoomConfigs(rec.roomConfigs || DEFAULT_ROOM_CONFIG);
    } else {
      setGlobalElectricity("");
      setGlobalWater("");
      setGlobalInternet("");
      setGlobalTrash("");
      
      // Auto-carry previous month's Current Readings and Fixed Costs to this month!
      let prevMonth = selectedMonth - 1;
      let prevYear = selectedYear;
      if (prevMonth < 0) {
        prevMonth = 11;
        prevYear -= 1;
      }
      
      const prevRec = records.find(r => r.year === prevYear && r.month === prevMonth);
      if (prevRec && prevRec.roomConfigs) {
        // Carry over global fixed references
        setGlobalInternet(prevRec.globalInternet || "");
        setGlobalTrash(prevRec.globalTrash || "");

        // Carry over individual room configs
        const carriedOverConfigs = prevRec.roomConfigs.map(c => ({
           elecPrev: c.elecCurr || "",
           elecCurr: "",
           waterPrev: c.waterCurr || "",
           waterCurr: "",
           extra: c.extra || "",
           internet: c.internet || "",
           trash: c.trash || ""
        }));
        setRoomConfigs(carriedOverConfigs);
      } else {
        setRoomConfigs(DEFAULT_ROOM_CONFIG);
      }
    }
  }, [selectedMonth, selectedYear, records, isLoaded]);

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

  const handleRoomConfigChange = (index, field, value) => {
    const newConfigs = [...roomConfigs];
    newConfigs[index] = { ...newConfigs[index], [field]: value };
    setRoomConfigs(newConfigs);
  };

  // --- Save Handler ---
  const handleSave = async () => {
    const elecCost = parseAmount(globalElectricity);
    const waterCost = parseAmount(globalWater);

    const docId = `${selectedYear}_${selectedMonth}`;
    const payload = {
      id: docId,
      year: selectedYear,
      month: selectedMonth,
      globalElectricity: elecCost,
      globalWater: waterCost,
      globalInternet: globalInternet,
      globalTrash: globalTrash,
      roomConfigs: roomConfigs
    };

    try {
      await setDoc(doc(db, "utility_months", docId), payload);
    } catch (error) {
      console.error("Firebase save error:", error);
      alert("Failed to save utilities to cloud. Ensure Firebase is connected.");
    }
  };

  if (!isLoaded) return null;

  const isCurrentMonth = selectedMonth === new Date().getMonth() && selectedYear === new Date().getFullYear();
  
  // Math: Proportional calculations
  const elecCost = parseAmount(globalElectricity);
  const waterCost = parseAmount(globalWater);

  const roomVolumes = roomConfigs.map(config => {
      const elecVol = Math.max(0, (parseFloat(config.elecCurr) || 0) - (parseFloat(config.elecPrev) || 0));
      const waterVol = Math.max(0, (parseFloat(config.waterCurr) || 0) - (parseFloat(config.waterPrev) || 0));
      return { elecVol, waterVol };
  });

  const totalElecVol = roomVolumes.reduce((acc, vol) => acc + vol.elecVol, 0);
  const totalWaterVol = roomVolumes.reduce((acc, vol) => acc + vol.waterVol, 0);

  const elecUnitPrice = totalElecVol > 0 ? (elecCost / totalElecVol) : 0;
  const waterUnitPrice = totalWaterVol > 0 ? (waterCost / totalWaterVol) : 0;

  // Monthly Profit = SUM(all room Total Due) - Global Bills for selected month
  const monthlyGlobalBills = elecCost + waterCost + parseAmount(globalInternet) + parseAmount(globalTrash);
  const monthlyTotalCollected = roomConfigs.reduce((sum, config, i) => {
    const { elecVol, waterVol } = roomVolumes[i];
    const roomElec = elecVol * elecUnitPrice;
    const roomWater = waterVol * waterUnitPrice;
    const roomExtra = parseAmount(config.extra);
    const roomInt = parseAmount(config.internet);
    const roomTrash = parseAmount(config.trash);
    return sum + roomElec + roomWater + roomExtra + roomInt + roomTrash;
  }, 0);
  const monthlyProfit = monthlyTotalCollected - monthlyGlobalBills;

  // Shared helper: compute profit for any one saved record using identical logic
  const calcMonthProfit = (rec) => {
    const gElec = parseAmount(rec.globalElectricity);
    const gWater = parseAmount(rec.globalWater);
    const gInt = parseAmount(rec.globalInternet);
    const gTrash = parseAmount(rec.globalTrash);
    const bills = gElec + gWater + gInt + gTrash;

    const vols = (rec.roomConfigs || []).map(c => ({
      eVol: Math.max(0, (parseFloat(c.elecCurr) || 0) - (parseFloat(c.elecPrev) || 0)),
      wVol: Math.max(0, (parseFloat(c.waterCurr) || 0) - (parseFloat(c.waterPrev) || 0))
    }));
    const totalEVol = vols.reduce((s, v) => s + v.eVol, 0);
    const totalWVol = vols.reduce((s, v) => s + v.wVol, 0);
    const ePrc = totalEVol > 0 ? (gElec / totalEVol) : 0;
    const wPrc = totalWVol > 0 ? (gWater / totalWVol) : 0;

    const collected = (rec.roomConfigs || []).reduce((sum, c, i) => {
      return sum
        + vols[i].eVol * ePrc
        + vols[i].wVol * wPrc
        + parseAmount(c.extra)
        + parseAmount(c.internet)
        + parseAmount(c.trash);
    }, 0);

    return collected - bills;
  };

  // All-Time Rent Savings = sum of each saved month's profit
  const allTimeUtilitySavings = records.reduce((acc, rec) => acc + calcMonthProfit(rec), 0);

  // Determine Unsaved Changes by comparing local states to cloud states natively
  const currentSavedRecord = records.find(r => r.year === selectedYear && r.month === selectedMonth);
  const hasUnsavedChanges = currentSavedRecord 
      ? (currentSavedRecord.globalElectricity !== elecCost || 
         currentSavedRecord.globalWater !== waterCost || 
         currentSavedRecord.globalInternet !== globalInternet ||
         currentSavedRecord.globalTrash !== globalTrash ||
         JSON.stringify(currentSavedRecord.roomConfigs) !== JSON.stringify(roomConfigs))
      : (elecCost > 0 || waterCost > 0 || globalInternet !== "" || globalTrash !== "" || JSON.stringify(roomConfigs) !== JSON.stringify(DEFAULT_ROOM_CONFIG));

  return (
    <div className="min-h-screen bg-background font-sans transition-colors duration-300 pb-20 lg:pb-12">
      {/* Header */}
      <header className="sticky top-0 z-10 glass border-b border-border/50 px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <div className="w-10 h-10 rounded-full flex items-center justify-center transition-colors bg-amber-500/10 text-amber-600">
                <Zap className="w-6 h-6" />
              </div>
              <h1 className="text-xl font-bold tracking-tight">Utility Split</h1>
            </div>
            
            {/* Global All-Time Utility Savings Stat */}
            <div className="hidden md:flex items-center gap-4 pl-4 border-l border-border/50 ml-2">
               <div className="flex flex-col">
                 <span className="text-secondary font-bold uppercase tracking-widest text-[9px] mb-0.5">All-Time Rent Savings</span>
                 <span className={cn(
                   "font-black text-sm",
                   allTimeUtilitySavings >= 0 ? "text-emerald-600" : "text-red-500"
                 )}>
                   {allTimeUtilitySavings >= 0 ? "+" : "-"}${formatCurrency(Math.abs(allTimeUtilitySavings))}
                 </span>
               </div>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="max-w-7xl mx-auto px-6 py-6 animate-in fade-in slide-in-from-bottom-4 duration-500 space-y-8">
        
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
              <span className="text-xs font-bold text-amber-600 tracking-widest uppercase">
                {selectedYear}
              </span>
            </div>
            <button onClick={handleNextMonth} className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-muted text-secondary hover:text-foreground transition-colors">
              <ChevronRight className="w-5 h-5"/>
            </button>
          </div>
          
          <button 
             onClick={handleJumpToToday}
             className={cn(
               "text-xs font-bold flex items-center gap-1 transition-all h-6",
               isCurrentMonth ? "opacity-0 pointer-events-none translate-y-2" : "opacity-100 text-amber-600 hover:underline translate-y-0"
             )}
          >
             <Calendar className="w-3 h-3"/> Return to Current Month
          </button>
        </div>

        <div className="lg:grid lg:grid-cols-12 lg:gap-10 lg:items-start">
           
           {/* Left Section on Desktop: Global Inputs */}
           <div className="lg:col-span-5 space-y-6 lg:sticky lg:top-24">
              <div className="flex items-center justify-between pb-2 border-b border-border/50">
                 <h2 className="text-xl font-bold flex items-center gap-2">
                   <HomeIcon className="w-5 h-5 text-secondary"/>
                   House Dashboard
                 </h2>
                 {hasUnsavedChanges ? (
                   <Button variant="primary" size="sm" icon={Save} onClick={handleSave} className="bg-amber-500 hover:bg-amber-600 text-white animate-in zoom-in-95 data-[state=open]:fade-in-0 px-4 py-1.5 h-auto text-xs shadow-md">
                     Save {MONTH_NAMES[selectedMonth]}
                   </Button>
                 ) : (
                   <span className="text-xs font-bold text-emerald-600 bg-emerald-500/10 px-3 py-1 rounded-full flex items-center gap-1 opacity-100 transition-opacity">
                     <Save className="w-3 h-3"/> Synced to Cloud
                   </span>
                 )}
              </div>

              <div className="space-y-4">
                 <div className="flex items-center gap-2 text-sm font-bold text-secondary uppercase tracking-widest pl-1 lg:mt-4">
                    <span className="w-4 h-px bg-border"/> Global Bills <span className="w-full h-px bg-border flex-1"/>
                 </div>
                 
                 <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-2">
                  <Card className={cn(
                     "border-border shadow-sm transition-colors relative overflow-hidden group",
                     elecCost > 0 && "border-amber-500/20 bg-amber-500/[0.02]"
                  )}>
                    <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity">
                      <Zap className="w-24 h-24 text-amber-500" />
                    </div>
                    <label className="relative z-10 text-sm font-bold flex flex-col justify-center text-amber-600 mb-2 min-h-[40px]">
                       <span className="flex items-center gap-1.5"><Zap className="w-4 h-4"/> Electricity Cost</span>
                       {elecUnitPrice > 0 && <span className="text-[10px] bg-amber-100 px-2 py-0.5 rounded-full mt-1 w-fit">${formatCurrency(elecUnitPrice)}/kWh</span>}
                    </label>
                    <div className="relative z-10">
                      <div className="absolute left-3 top-1/2 -translate-y-1/2 text-secondary font-bold">$</div>
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="0.00"
                        value={globalElectricity}
                        onChange={(e) => setGlobalElectricity(formatAmountInput(e.target.value))}
                        className="w-full pl-7 pr-3 py-2 rounded-lg border border-border bg-background focus:outline-none focus:ring-2 focus:ring-amber-500/30 font-black text-xl transition-all"
                      />
                    </div>
                  </Card>

                  <Card className={cn(
                     "border-border shadow-sm transition-colors relative overflow-hidden group",
                     waterCost > 0 && "border-blue-500/20 bg-blue-500/[0.02]"
                  )}>
                    <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity">
                      <Droplets className="w-24 h-24 text-blue-500" />
                    </div>
                    <label className="relative z-10 text-sm font-bold flex flex-col justify-center text-blue-600 mb-2 min-h-[40px]">
                       <span className="flex items-center gap-1.5"><Droplets className="w-4 h-4"/> Water Cost</span>
                       {waterUnitPrice > 0 && <span className="text-[10px] bg-blue-100 px-2 py-0.5 rounded-full mt-1 w-fit">${formatCurrency(waterUnitPrice)}/m³</span>}
                    </label>
                    <div className="relative z-10">
                      <div className="absolute left-3 top-1/2 -translate-y-1/2 text-secondary font-bold">$</div>
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="0.00"
                        value={globalWater}
                        onChange={(e) => setGlobalWater(formatAmountInput(e.target.value))}
                        className="w-full pl-7 pr-3 py-2 rounded-lg border border-border bg-background focus:outline-none focus:ring-2 focus:ring-blue-500/30 font-black text-xl transition-all"
                      />
                    </div>
                  </Card>

                  <Card className={cn(
                     "border-border shadow-sm transition-colors relative overflow-hidden group",
                     globalInternet && "border-purple-500/20 bg-purple-500/[0.02]"
                  )}>
                    <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity">
                       <Wifi className="w-24 h-24 text-purple-500" />
                    </div>
                    <label className="relative z-10 text-sm font-bold flex flex-col justify-center text-purple-600 mb-2 min-h-[40px]">
                       <span className="flex items-center gap-1.5"><Wifi className="w-4 h-4"/> Internet Cost</span>
                       <span className="text-[10px] text-secondary font-medium tracking-widest mt-1">Ref Only</span>
                    </label>
                    <div className="relative z-10">
                      <div className="absolute left-3 top-1/2 -translate-y-1/2 text-secondary font-bold">$</div>
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="0.00"
                        value={globalInternet}
                        onChange={(e) => setGlobalInternet(formatAmountInput(e.target.value))}
                        className="w-full pl-7 pr-3 py-2 rounded-lg border border-border bg-background focus:outline-none focus:ring-2 focus:ring-purple-500/30 font-black text-xl transition-all"
                      />
                    </div>
                  </Card>

                  <Card className={cn(
                     "border-border shadow-sm transition-colors relative overflow-hidden group",
                     globalTrash && "border-stone-500/20 bg-stone-500/[0.02]"
                  )}>
                    <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity">
                       <Trash2 className="w-24 h-24 text-stone-500" />
                    </div>
                    <label className="relative z-10 text-sm font-bold flex flex-col justify-center text-stone-600 mb-2 min-h-[40px]">
                       <span className="flex items-center gap-1.5"><Trash2 className="w-4 h-4"/> Trash Cost</span>
                       <span className="text-[10px] text-secondary font-medium tracking-widest mt-1">Ref Only</span>
                    </label>
                    <div className="relative z-10">
                      <div className="absolute left-3 top-1/2 -translate-y-1/2 text-secondary font-bold">$</div>
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="0.00"
                        value={globalTrash}
                        onChange={(e) => setGlobalTrash(formatAmountInput(e.target.value))}
                        className="w-full pl-7 pr-3 py-2 rounded-lg border border-border bg-background focus:outline-none focus:ring-2 focus:ring-stone-500/30 font-black text-xl transition-all"
                      />
                    </div>
                  </Card>
                </div>
              </div>

              {/* Monthly Profit Card */}
              <Card className={cn(
                "relative overflow-hidden border shadow-sm transition-all",
                monthlyProfit > 0
                  ? "bg-gradient-to-br from-emerald-50 to-teal-50 border-emerald-500/30"
                  : monthlyProfit < 0
                  ? "bg-gradient-to-br from-red-50 to-rose-50 border-red-400/30"
                  : "bg-muted border-border"
              )}>
                <div className="absolute top-0 right-0 p-4 opacity-10">
                  <Calculator className="w-20 h-20" />
                </div>
                <div className="relative z-10">
                  <p className={cn(
                    "text-xs font-bold uppercase tracking-widest mb-1",
                    monthlyProfit >= 0 ? "text-emerald-700" : "text-red-600"
                  )}>
                    {MONTH_NAMES[selectedMonth]} Profit
                  </p>
                  <p className={cn(
                    "text-4xl font-black",
                    monthlyProfit > 0 ? "text-emerald-600" : monthlyProfit < 0 ? "text-red-500" : "text-secondary"
                  )}>
                    {monthlyProfit >= 0 ? "+" : "-"}${formatCurrency(Math.abs(monthlyProfit))}
                  </p>
                  <div className="mt-3 pt-3 border-t border-border/40 flex items-center justify-between text-xs">
                    <span className="text-secondary font-medium">Collected</span>
                    <span className="font-bold">${formatCurrency(monthlyTotalCollected)}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs mt-1">
                    <span className="text-secondary font-medium">Paid Out</span>
                    <span className="font-bold text-red-500">-${formatCurrency(monthlyGlobalBills)}</span>
                  </div>
                </div>
              </Card>
           </div>

           {/* Right Section on Desktop: Room Ledger */}
           <div className="lg:col-span-7 space-y-4 mt-12 lg:mt-0">
              <div className="flex items-center gap-2 text-sm font-bold text-secondary uppercase tracking-widest pl-1 lg:mt-[68px]">
                 <span className="w-4 h-px bg-border"/> Room Specific Ledgers <span className="w-full h-px bg-border flex-1"/>
              </div>

              <div className="grid gap-6">
                 {roomConfigs.map((config, index) => {
                    const { elecVol, waterVol } = roomVolumes[index];
                    
                    const extraCost = parseAmount(config.extra);
                    const internetCost = parseAmount(config.internet);
                    const trashCost = parseAmount(config.trash);

                    const roomElecCost = elecVol * elecUnitPrice;
                    const roomWaterCost = waterVol * waterUnitPrice;
                    
                    const sumUtilities = roomElecCost + roomWaterCost;
                    const sumFixed = extraCost + internetCost + trashCost;
                    const roomTotal = sumUtilities + sumFixed;

                    return (
                      <Card key={index} className="overflow-hidden p-0 border border-border/80 shadow-sm transition-all hover:shadow-md">
                        <div className="p-4 bg-gradient-to-r from-muted to-background border-b border-border/50 flex items-center justify-between">
                           <div className="flex items-center gap-2">
                              <div className="w-8 h-8 rounded-full bg-foreground text-background flex items-center justify-center font-bold font-mono">
                                {index + 1}
                              </div>
                              <h3 className="font-bold text-lg">Room {index + 1}</h3>
                           </div>
                           <div className="text-right">
                              <p className="text-xs text-secondary font-bold uppercase tracking-widest">Total Due</p>
                              <p className="text-3xl font-black text-emerald-600">${formatCurrency(roomTotal)}</p>
                           </div>
                        </div>
                        
                        <div className="p-4 space-y-4">
                           <div className="grid sm:grid-cols-2 gap-4">
                              {/* Room Electricity Input */}
                              <div className="bg-amber-500/5 p-3 rounded-xl border border-amber-500/20">
                                <label className="text-xs font-bold flex items-center justify-between text-amber-600 uppercase mb-2 tracking-widest">
                                  <span className="flex items-center gap-1"><Zap className="w-3 h-3"/> Electricity</span>
                                </label>
                                <div className="grid grid-cols-2 gap-2 mb-2">
                                   <div>
                                      <span className="text-[10px] font-bold text-secondary uppercase tracking-widest mb-1 block">Old Index</span>
                                      <input
                                        type="number"
                                        min="0"
                                        placeholder="0"
                                        value={config.elecPrev}
                                        onChange={(e) => handleRoomConfigChange(index, 'elecPrev', e.target.value)}
                                        className="w-full px-3 py-1.5 rounded-md border border-amber-500/30 bg-background focus:outline-none focus:ring-2 focus:ring-amber-500/50 font-bold text-xs transition-all"
                                      />
                                   </div>
                                   <div>
                                      <span className="text-[10px] font-bold text-amber-600 uppercase tracking-widest mb-1 block">New Index</span>
                                      <input
                                        type="number"
                                        min="0"
                                        placeholder="0"
                                        value={config.elecCurr}
                                        onChange={(e) => handleRoomConfigChange(index, 'elecCurr', e.target.value)}
                                        className="w-full px-3 py-1.5 rounded-md border border-amber-500/30 bg-background focus:outline-none focus:ring-2 focus:ring-amber-500/50 font-bold text-xs transition-all"
                                      />
                                   </div>
                                </div>
                                <div className="flex items-center justify-between text-sm border-t border-amber-500/20 pt-1.5 mt-1">
                                  <span className="text-xs font-bold text-secondary">Vol: {elecVol} kWh</span>
                                  <span className="font-black text-amber-600">${formatCurrency(roomElecCost)}</span>
                                </div>
                              </div>

                              {/* Room Water Input */}
                              <div className="bg-blue-500/5 p-3 rounded-xl border border-blue-500/20">
                                <label className="text-xs font-bold flex items-center justify-between text-blue-600 uppercase mb-2 tracking-widest">
                                  <span className="flex items-center gap-1"><Droplets className="w-3 h-3"/> Water</span>
                                </label>
                                <div className="grid grid-cols-2 gap-2 mb-2">
                                   <div>
                                      <span className="text-[10px] font-bold text-secondary uppercase tracking-widest mb-1 block">Old Index</span>
                                      <input
                                        type="number"
                                        min="0"
                                        placeholder="0"
                                        value={config.waterPrev}
                                        onChange={(e) => handleRoomConfigChange(index, 'waterPrev', e.target.value)}
                                        className="w-full px-3 py-1.5 rounded-md border border-blue-500/30 bg-background focus:outline-none focus:ring-2 focus:ring-blue-500/50 font-bold text-xs transition-all"
                                      />
                                   </div>
                                   <div>
                                      <span className="text-[10px] font-bold text-blue-600 uppercase tracking-widest mb-1 block">New Index</span>
                                      <input
                                        type="number"
                                        min="0"
                                        placeholder="0"
                                        value={config.waterCurr}
                                        onChange={(e) => handleRoomConfigChange(index, 'waterCurr', e.target.value)}
                                        className="w-full px-3 py-1.5 rounded-md border border-blue-500/30 bg-background focus:outline-none focus:ring-2 focus:ring-blue-500/50 font-bold text-xs transition-all"
                                      />
                                   </div>
                                </div>
                                <div className="flex items-center justify-between text-sm border-t border-blue-500/20 pt-1.5 mt-1">
                                  <span className="text-xs font-bold text-secondary">Vol: {waterVol} m³</span>
                                  <span className="font-black text-blue-600">${formatCurrency(roomWaterCost)}</span>
                                </div>
                              </div>
                           </div>

                           {/* Room Fixed Fees Input */}
                           <div className="bg-muted/30 px-4 py-3 rounded-xl border border-border/50">
                              <label className="text-xs font-bold flex items-center gap-1.5 text-secondary uppercase tracking-widest mb-3">
                                Fixed Room Fees
                              </label>
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                {/* Rent */}
                                <div>
                                  <span className="text-[10px] uppercase font-bold text-foreground mb-1 block">Rent / Core</span>
                                  <div className="relative">
                                    <div className="absolute left-2.5 top-1/2 -translate-y-1/2 text-secondary font-bold text-xs">$</div>
                                    <input
                                      type="text"
                                      inputMode="decimal"
                                      placeholder="0.00"
                                      value={config.extra}
                                      onChange={(e) => handleRoomConfigChange(index, 'extra', formatAmountInput(e.target.value))}
                                      className="w-full pl-6 pr-2 py-1.5 rounded-lg border border-border bg-background focus:outline-none focus:ring-2 focus:ring-foreground/20 font-bold text-sm transition-all"
                                    />
                                  </div>
                                </div>
                                
                                {/* Internet */}
                                <div>
                                  <span className="text-[10px] uppercase font-bold text-foreground mb-1 block flex items-center gap-1"><Wifi className="w-3 h-3"/> Internet</span>
                                  <div className="relative">
                                    <div className="absolute left-2.5 top-1/2 -translate-y-1/2 text-secondary font-bold text-xs">$</div>
                                    <input
                                      type="number"
                                      min="0"
                                      step="new"
                                      placeholder="0.00"
                                      value={config.internet}
                                      onChange={(e) => handleRoomConfigChange(index, 'internet', e.target.value)}
                                      className="w-full pl-6 pr-2 py-1.5 rounded-lg border border-border bg-background focus:outline-none focus:ring-2 focus:ring-foreground/20 font-bold text-sm transition-all"
                                    />
                                  </div>
                                </div>

                                {/* Trash */}
                                <div>
                                  <span className="text-[10px] uppercase font-bold text-foreground mb-1 block flex items-center gap-1"><Trash2 className="w-3 h-3"/> Trash</span>
                                  <div className="relative">
                                    <div className="absolute left-2.5 top-1/2 -translate-y-1/2 text-secondary font-bold text-xs">$</div>
                                    <input
                                      type="number"
                                      min="0"
                                      step="new"
                                      placeholder="0.00"
                                      value={config.trash}
                                      onChange={(e) => handleRoomConfigChange(index, 'trash', e.target.value)}
                                      className="w-full pl-6 pr-2 py-1.5 rounded-lg border border-border bg-background focus:outline-none focus:ring-2 focus:ring-foreground/20 font-bold text-sm transition-all"
                                    />
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center justify-between text-sm border-t border-border/50 pt-2 mt-3">
                                <span className="text-xs font-bold text-secondary">Sum Fixed Fees</span>
                                <span className="font-black text-foreground">${formatCurrency(sumFixed)}</span>
                              </div>
                           </div>
                        </div>
                      </Card>
                    );
                 })}
              </div>
           </div>
        </div>

      </main>
    </div>
  );
}
