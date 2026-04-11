import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(value) {
  return Number(value).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

export function formatAmountInput(value) {
  if (value === null || value === undefined) return '';
  let numericStr = value.toString().replace(/[^0-9.]/g, '');
  
  const parts = numericStr.split('.');
  if (parts.length > 2) {
    parts.pop();
    numericStr = parts.join('.');
  }
  
  if (!numericStr) return '';
  
  const [whole, decimal] = numericStr.split('.');
  let formattedWhole = '';
  if (whole) formattedWhole = Number(whole).toLocaleString("en-US");
  
  if (decimal !== undefined) return `${formattedWhole}.${decimal.slice(0, 2)}`;
  return formattedWhole;
}

export function parseAmount(value) {
  if (!value) return 0;
  return parseFloat(value.toString().replace(/,/g, '')) || 0;
}
