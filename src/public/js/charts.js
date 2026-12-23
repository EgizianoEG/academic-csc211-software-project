/** Creates and disposes Chart.js visualizations using report data and theme-aware formatting. */

import { minorToChartNumber, formatCurrency } from './money.js';
import { state, getUserCurrency } from './state.js';

const chartRegistry = new WeakMap();

const LIGHT_SLICE_COLORS = [
  '#0F5132',
  '#B45309',
  '#1E293B',
  '#047857',
  '#9A3412',
  '#334155',
  '#0D9488',
  '#7C2D12',
  '#475569',
  '#065F46'
];

const DARK_SLICE_COLORS = [
  '#10B981',
  '#FBBF24',
  '#38BDF8',
  '#34D399',
  '#FB923C',
  '#A7F3D0',
  '#FDE68A',
  '#6EE7B7',
  '#F59E0B',
  '#94A3B8'
];

function getChartThemeTokens() {
  const isDark = state.resolvedTheme === 'dark';
  return {
    isDark,
    textColor: isDark ? '#E2E8F0' : '#0F172A',
    mutedTextColor: isDark ? '#CBD5E1' : '#475569',
    gridColor: isDark ? 'rgba(148, 163, 184, 0.22)' : 'rgba(71, 85, 105, 0.16)',
    surfaceColor: isDark ? '#111B20' : '#FFFFFF',
    incomeColor: isDark ? '#10B981' : '#0F5132',
    expenseColor: isDark ? '#F87171' : '#991B1B',
    sliceColors: isDark ? DARK_SLICE_COLORS : LIGHT_SLICE_COLORS
  };
}

/**
 * Destroy any existing Chart.js instance attached to the given canvas.
 * @param {HTMLCanvasElement|null} canvas
 */
export function destroyChart(canvas) {
  if (!canvas) return;
  const existing = chartRegistry.get(canvas);
  if (existing) {
    existing.destroy();
    chartRegistry.delete(canvas);
  }
}

/**
 * Render an expense-by-category doughnut chart.
 * @param {HTMLCanvasElement|null} canvas
 * @param {Array<{ categoryName: string, totalAmount: string }>} items
 * @returns {object|null}
 */
export function renderCategoryDoughnutChart(canvas, items) {
  if (!canvas || typeof window.Chart !== 'function') return null;
  destroyChart(canvas);

  const nonZero = (items || []).filter((item) => minorToChartNumber(item.totalAmount) > 0);
  if (nonZero.length === 0) return null;

  const tokens = getChartThemeTokens();
  const currency = getUserCurrency();
  const labels = nonZero.map((item) => item.categoryName);
  const values = nonZero.map((item) => minorToChartNumber(item.totalAmount));
  const rawMinorValues = nonZero.map((item) => item.totalAmount);

  const chart = new window.Chart(canvas.getContext('2d'), {
    type: 'doughnut',
    data: {
      labels,
      datasets: [
        {
          data: values,
          backgroundColor: nonZero.map((_, idx) => tokens.sliceColors[idx % tokens.sliceColors.length]),
          borderColor: tokens.surfaceColor,
          borderWidth: 2
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '58%',
      plugins: {
        legend: {
          position: 'bottom',
          labels: {
            color: tokens.textColor,
            boxWidth: 12,
            padding: 14,
            font: { size: 12, weight: '600' }
          }
        },
        tooltip: {
          callbacks: {
            label(ctx) {
              const rawMinor = rawMinorValues[ctx.dataIndex] ?? '0';
              return `${ctx.label}: ${formatCurrency(rawMinor, currency)}`;
            }
          }
        }
      }
    }
  });

  chartRegistry.set(canvas, chart);
  return chart;
}

/**
 * Render an income-vs-expense grouped bar chart for daily or monthly series.
 * @param {HTMLCanvasElement|null} canvas
 * @param {Array<{ label: string, income: string, expenses: string }>} series
 * @returns {object|null}
 */
export function renderCashflowBarChart(canvas, series) {
  if (!canvas || typeof window.Chart !== 'function') return null;
  destroyChart(canvas);

  const rows = series || [];
  if (rows.length === 0) return null;

  const tokens = getChartThemeTokens();
  const currency = getUserCurrency();
  const labels = rows.map((row) => row.label);
  const incomeValues = rows.map((row) => minorToChartNumber(row.income));
  const expenseValues = rows.map((row) => minorToChartNumber(row.expenses));

  const chart = new window.Chart(canvas.getContext('2d'), {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: 'Income',
          data: incomeValues,
          backgroundColor: tokens.incomeColor,
          borderRadius: 4
        },
        {
          label: 'Expenses',
          data: expenseValues,
          backgroundColor: tokens.expenseColor,
          borderRadius: 4
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: {
        mode: 'index',
        intersect: false
      },
      scales: {
        x: {
          ticks: {
            color: tokens.mutedTextColor,
            maxRotation: 0,
            autoSkip: true
          },
          grid: {
            display: false
          }
        },
        y: {
          beginAtZero: true,
          ticks: {
            color: tokens.mutedTextColor
          },
          grid: {
            color: tokens.gridColor
          }
        }
      },
      plugins: {
        legend: {
          position: 'top',
          align: 'end',
          labels: {
            color: tokens.textColor,
            boxWidth: 12,
            font: { size: 12, weight: '600' }
          }
        },
        tooltip: {
          callbacks: {
            label(ctx) {
              const row = rows[ctx.dataIndex];
              const minorStr = ctx.datasetIndex === 0 ? row?.income : row?.expenses;
              return `${ctx.dataset.label}: ${formatCurrency(minorStr || '0', currency)}`;
            }
          }
        }
      }
    }
  });

  chartRegistry.set(canvas, chart);
  return chart;
}
