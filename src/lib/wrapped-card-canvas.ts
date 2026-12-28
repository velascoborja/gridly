import { formatSavingsRate } from "./annual-savings-rate.ts";
import { TAG_COLORS } from "./tags.ts";
import { formatCurrency, formatMonthName } from "./utils.ts";
import type { YearWrappedData } from "./wrapped.ts";

export interface WrappedCardLabels {
  brandTag: string;
  archetypeTitle: string;
  endingBalanceLabel: string;
  totalSavingsLabel: string;
  savingsRateLabel: string;
  monthlyRhythmLabel: string;
  bestMonthLabel: string;
  streakLabel: string;
  streakValue: string;
  positiveMonthsLabel: string;
  positiveMonthsValue: string;
  investedLabel: string;
  avgSavingsLabel: string;
  topTagLabel: string;
  interestsLabel: string;
  incomeLabel: string;
  footerBrand: string;
}

const GRIDLY_MONOGRAM_PATH =
  "M36 15H55L46 24H36A12 12 0 0 0 36 48H48V40H34L42 32H57V57H36A21 21 0 0 1 36 15Z";

function readCssToken(styles: CSSStyleDeclaration, name: string, fallback: string): string {
  const value = styles.getPropertyValue(name).trim();
  return value || fallback;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

function capitalizeFirst(value: string): string {
  if (!value) return value;
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function formatSignedCurrency(amount: number, locale: string): string {
  const formatted = formatCurrency(amount, locale);
  return amount > 0 ? `+${formatted}` : formatted;
}

function drawGridlyMark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  bgColor: string,
  fgColor: string
) {
  const scale = size / 72;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  drawRoundedRect(ctx, 0, 0, 72, 72, 16);
  ctx.fillStyle = bgColor;
  ctx.fill();

  if (typeof Path2D !== "undefined") {
    ctx.fillStyle = fgColor;
    ctx.fill(new Path2D(GRIDLY_MONOGRAM_PATH));
  }
  ctx.restore();
}

export async function renderWrappedCardPng(
  data: YearWrappedData,
  labels: WrappedCardLabels,
  locale: string
): Promise<Blob> {
  if (typeof document === "undefined") {
    throw new Error("PNG export is only available in the browser");
  }

  if (document.fonts?.ready) {
    await document.fonts.ready;
  }

  const width = 1080;
  const height = 1350;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not initialize 2D canvas context");
  }

  const rootStyles = getComputedStyle(document.documentElement);
  const bg = readCssToken(rootStyles, "--wrapped-bg", "#070d1c");
  const surface = readCssToken(rootStyles, "--wrapped-surface", "#0f182d");
  const primary = readCssToken(rootStyles, "--primary", "#533afd");
  const fg = readCssToken(rootStyles, "--hero-foreground", "#f8fafc");
  const muted = readCssToken(rootStyles, "--hero-muted-foreground", "rgb(248 250 252 / 0.68)");
  const hairline = readCssToken(rootStyles, "--hero-border", "rgb(255 255 255 / 0.12)");
  const positive = readCssToken(rootStyles, "--hero-positive", "#6ee7b7");
  const negative = readCssToken(rootStyles, "--hero-negative", "#fda4af");
  const accent = readCssToken(rootStyles, "--hero-accent", "#b9b9f9");
  const track = readCssToken(rootStyles, "--wrapped-track", "rgb(255 255 255 / 0.14)");

  const computedBodyFont = getComputedStyle(document.body).fontFamily;
  const fontFamily = computedBodyFont || "Geist, system-ui, -apple-system, sans-serif";

  // 1. Matte deep obsidian navy canvas (zero glowing blobs, zero blueprint grid)
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Crisp brand-purple top architectural bar
  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, width, 8);

  const padX = 76;
  const contentW = width - padX * 2;

  // 2. Editorial Masthead: Gridly mark + wordmark on left, plain brand tag on right
  drawGridlyMark(ctx, padX, 72, 44, primary, fg);
  ctx.fillStyle = fg;
  ctx.font = `500 32px ${fontFamily}`;
  ctx.fillText("Gridly", padX + 60, 105);

  ctx.fillStyle = muted;
  ctx.font = `500 24px ${fontFamily}`;
  const tagW = ctx.measureText(labels.brandTag).width;
  ctx.fillText(labels.brandTag, width - padX - tagW, 103);

  // 3. Monumental Display Year + Archetype Headline
  ctx.fillStyle = fg;
  ctx.font = `300 144px ${fontFamily}`;
  ctx.fillText(String(data.year), padX - 4, 272);

  ctx.fillStyle = muted;
  ctx.font = `400 34px ${fontFamily}`;
  ctx.fillText(truncateText(ctx, labels.archetypeTitle, contentW), padX, 330);

  // Architectural hairline rule
  ctx.strokeStyle = hairline;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, 376);
  ctx.lineTo(padX + contentW, 376);
  ctx.stroke();

  // 4. Primary 2-Column Financial Ledger (Ending Balance | Net Savings)
  const ledgerTop = 414;
  const ledgerBottom = 604;
  const midX = padX + contentW / 2;

  // Vertical divider
  ctx.strokeStyle = hairline;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(midX, ledgerTop + 4);
  ctx.lineTo(midX, ledgerBottom - 4);
  ctx.stroke();

  // Left: Ending Balance
  ctx.fillStyle = muted;
  ctx.font = `500 22px ${fontFamily}`;
  ctx.fillText(labels.endingBalanceLabel, padX, ledgerTop + 26);

  ctx.fillStyle = fg;
  ctx.font = `300 62px ${fontFamily}`;
  ctx.fillText(
    truncateText(ctx, formatCurrency(data.endingBalance, locale), contentW / 2 - 40),
    padX,
    ledgerTop + 112
  );

  const deltaText = formatSignedCurrency(data.balanceDelta, locale);
  ctx.fillStyle =
    data.balanceDelta > 0
      ? positive
      : data.balanceDelta < 0
        ? negative
        : muted;
  ctx.font = `500 24px ${fontFamily}`;
  ctx.fillText(deltaText, padX, ledgerTop + 166);

  // Right: Net Savings + Savings Rate
  const rightColX = midX + 44;
  ctx.fillStyle = muted;
  ctx.font = `500 22px ${fontFamily}`;
  ctx.fillText(labels.totalSavingsLabel, rightColX, ledgerTop + 26);

  ctx.fillStyle =
    data.totalSavings > 0
      ? positive
      : data.totalSavings < 0
        ? negative
        : fg;
  ctx.font = `300 62px ${fontFamily}`;
  ctx.fillText(
    truncateText(ctx, formatSignedCurrency(data.totalSavings, locale), contentW / 2 - 44),
    rightColX,
    ledgerTop + 112
  );

  const rateDisplay =
    data.savingsRate !== null ? formatSavingsRate(data.savingsRate, locale) : "—";
  ctx.fillStyle = muted;
  ctx.font = `400 24px ${fontFamily}`;
  ctx.fillText(`${labels.savingsRateLabel}: ${rateDisplay}`, rightColX, ledgerTop + 166);

  // 5. Full-Width Matte Chart Surface: 12-Month Rhythm
  const chartY = 644;
  const chartH = 290;
  drawRoundedRect(ctx, padX, chartY, contentW, chartH, 16);
  ctx.fillStyle = surface;
  ctx.fill();
  ctx.strokeStyle = hairline;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = muted;
  ctx.font = `500 22px ${fontFamily}`;
  ctx.fillText(labels.monthlyRhythmLabel, padX + 36, chartY + 48);

  const series = data.monthlySeries;
  const maxAbs = Math.max(1, ...series.map((point) => Math.abs(point.savings)));
  const hasNegatives = series.some((point) => point.savings < 0);
  const plotLeft = padX + 36;
  const plotRight = padX + contentW - 36;
  const plotTop = chartY + 80;
  const plotBottom = chartY + chartH - 58;
  const plotHeight = plotBottom - plotTop;
  const zeroY = hasNegatives ? plotTop + plotHeight * 0.68 : plotBottom;

  // Crisp zero baseline
  ctx.strokeStyle = hairline;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(plotLeft, zeroY);
  ctx.lineTo(plotRight, zeroY);
  ctx.stroke();

  const barCount = Math.max(1, series.length);
  const slotW = (plotRight - plotLeft) / barCount;
  const barW = Math.min(40, slotW * 0.52);

  for (let i = 0; i < series.length; i++) {
    const point = series[i];
    const centerX = plotLeft + slotW * i + slotW / 2;
    const bx = centerX - barW / 2;
    const isBest = data.bestSavingsMonth?.month === point.month && point.savings > 0;
    const availableSpan = point.savings >= 0 ? zeroY - plotTop : plotBottom - zeroY;
    const rawBarH = (Math.abs(point.savings) / maxAbs) * Math.max(12, availableSpan - 8);
    const bh = point.savings === 0 ? 4 : Math.max(8, rawBarH);
    const by = point.savings >= 0 ? zeroY - bh : zeroY;

    drawRoundedRect(ctx, bx, by, barW, bh, 4);
    if (isBest) {
      ctx.fillStyle = primary;
    } else if (point.savings > 0) {
      ctx.fillStyle = positive;
    } else if (point.savings < 0) {
      ctx.fillStyle = negative;
    } else {
      ctx.fillStyle = track;
    }
    ctx.fill();

    const shortMonth = capitalizeFirst(
      formatMonthName(point.month, locale, "short").replace(".", "").slice(0, 3)
    );
    ctx.fillStyle = isBest ? fg : muted;
    ctx.font = `${isBest ? 600 : 400} 19px ${fontFamily}`;
    const lw = ctx.measureText(shortMonth).width;
    ctx.fillText(shortMonth, centerX - lw / 2, chartY + chartH - 22);
  }

  // 6. Clean Hairline-Divided 2×2 Editorial Matrix (zero nested card boxes)
  const matrixTop = 982;
  const rowH = 128;

  const tiles: Array<{ label: string; value: string; accentColor?: string; dotColor?: string }> = [
    {
      label: labels.bestMonthLabel,
      value: data.bestSavingsMonth
        ? `${capitalizeFirst(formatMonthName(data.bestSavingsMonth.month, locale))} ${formatSignedCurrency(data.bestSavingsMonth.savings, locale)}`
        : "—",
      accentColor: positive,
    },
    data.longestPositiveStreak
      ? {
          label: labels.streakLabel,
          value: labels.streakValue,
          accentColor: fg,
        }
      : {
          label: labels.positiveMonthsLabel,
          value: labels.positiveMonthsValue,
          accentColor: fg,
        },
    data.totalInvestment > 0
      ? {
          label: labels.investedLabel,
          value: formatCurrency(data.totalInvestment, locale),
          accentColor: accent,
        }
      : {
          label: labels.avgSavingsLabel,
          value: formatSignedCurrency(data.avgMonthlySavings, locale),
          accentColor: data.avgMonthlySavings >= 0 ? positive : negative,
        },
    data.topTags[0]
      ? {
          label: labels.topTagLabel,
          value: `${data.topTags[0].tag.name} ${formatCurrency(data.topTags[0].totalAmount, locale)}`,
          dotColor: TAG_COLORS[data.topTags[0].tag.color]?.text ?? accent,
        }
      : data.totalInterests > 0
        ? {
            label: labels.interestsLabel,
            value: formatCurrency(data.totalInterests, locale),
            accentColor: positive,
          }
        : {
            label: labels.incomeLabel,
            value: formatCurrency(data.totalIncome, locale),
            accentColor: fg,
          },
  ];

  // Outer horizontal rules + center crosshairs
  ctx.strokeStyle = hairline;
  ctx.lineWidth = 1.5;
  for (const y of [matrixTop, matrixTop + rowH, matrixTop + rowH * 2]) {
    ctx.beginPath();
    ctx.moveTo(padX, y);
    ctx.lineTo(padX + contentW, y);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(midX, matrixTop);
  ctx.lineTo(midX, matrixTop + rowH * 2);
  ctx.stroke();

  tiles.forEach((tile, index) => {
    const col = index % 2;
    const row = Math.floor(index / 2);
    const tx = col === 0 ? padX : midX + 44;
    const ty = matrixTop + row * rowH;
    const colW = contentW / 2 - (col === 0 ? 32 : 44);

    ctx.fillStyle = muted;
    ctx.font = `500 21px ${fontFamily}`;
    ctx.fillText(truncateText(ctx, tile.label, colW), tx, ty + 42);

    let valueX = tx;
    let maxValW = colW;
    if (tile.dotColor) {
      ctx.beginPath();
      ctx.arc(valueX + 7, ty + 84, 7, 0, Math.PI * 2);
      ctx.fillStyle = tile.dotColor;
      ctx.fill();
      valueX += 24;
      maxValW -= 24;
    }

    ctx.fillStyle = tile.accentColor ?? fg;
    ctx.font = `400 32px ${fontFamily}`;
    ctx.fillText(truncateText(ctx, tile.value, maxValW), valueX, ty + 94);
  });

  // 7. Quiet Editorial Footer
  ctx.fillStyle = muted;
  ctx.font = `400 22px ${fontFamily}`;
  ctx.fillText(labels.footerBrand, padX, height - 48);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error("Failed to encode Wrapped PNG card"));
      }
    }, "image/png");
  });
}
