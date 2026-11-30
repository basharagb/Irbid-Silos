// ==============================
// 🎨 Color Mapping Utilities
// ==============================

import { stateForTemp } from './thresholds.js';

const STATUS_COLORS = {
  normal: '#46d446',     // 🟢 Green
  warn: '#c7c150',       // 🟡 Yellow  
  critical: '#d14141',   // 🔴 Red
  disconnect: '#8c9494'  // ⚫ Gray (matches old system)
};

export const colorMapper = {
  getColorByStatus(status) {
    return STATUS_COLORS[status] || STATUS_COLORS.disconnect;
  }
};

// ==============================
// 🌡️ Temperature Status Evaluation
// ==============================
export const getStatusColor = (temperature, product = null) => {
  const status = stateForTemp(temperature, product);
  return { status, color: STATUS_COLORS[status] };
};

// ==============================
// 📊 Status Priority Ranking
// ==============================
export const getWorstStatus = (statuses) => {
  const priority = { disconnect: 4, critical: 3, warn: 2, normal: 1 };
  
  let worstStatus = 'normal';
  let highestPriority = 0;
  
  for (const status of statuses) {
    const currentPriority = priority[status] || 0;
    if (currentPriority > highestPriority) {
      highestPriority = currentPriority;
      worstStatus = status;
    }
  }
  
  return worstStatus;
};