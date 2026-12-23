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

function formatSignedCurrency(amount: number, locale: string): string {
  const formatted = formatCurrency(amount, locale);
  return amount > 0 ? `+${formatted}` : formatted;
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

  const computedBodyFont = getComputedStyle(document.body).fontFamily;
  const fontFamily = computedBodyFont || "Geist, system-ui, -apple-system, sans-serif";

  // 1. Deep dark brand background
  const bgGradient = ctx.createLinearGradient(0, 0, width, height);
  bgGradient.addColorStop(0, "#070c1f");
  bgGradient.addColorStop(0.45, "#0d1633");
  bgGradient.addColorStop(1, "#040814");
  ctx.fillStyle = bgGradient;
  ctx.fillRect(0, 0, width, height);

  // Ambient brand orbs
  const orbPurple = ctx.createRadialGradient(180, 160, 20, 180, 160, 560);
  orbPurple.addColorStop(0, "rgba(83, 58, 253, 0.34)");
  orbPurple.addColorStop(1, "rgba(83, 58, 253, 0)");
  ctx.fillStyle = orbPurple;
  ctx.fillRect(0, 0, width, height);

  const accentOrbColor = data.isPositiveYear
    ? "rgba(110, 231, 183, 0.22)"
    : "rgba(249, 107, 238, 0.2)";
  const orbSecondary = ctx.createRadialGradient(900, 1080, 20, 900, 1080, 520);
  orbSecondary.addColorStop(0, accentOrbColor);
  orbSecondary.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = orbSecondary;
  ctx.fillRect(0, 0, width, height);

  // Faint architectural grid
  ctx.strokeStyle = "rgba(255, 255, 255, 0.035)";
  ctx.lineWidth = 1;
  for (let gx = 72; gx < width; gx += 72) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, height);
    ctx.stroke();
  }
  for (let gy = 72; gy < height; gy += 72) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(width, gy);
    ctx.stroke();
  }

  const padX = 72;
  const contentW = width - padX * 2;

  // 2. Top header bar
  ctx.fillStyle = "#ffffff";
  ctx.font = `500 34px ${fontFamily}`;
  ctx.fillText("Gridly", padX, 112);

  // Brand pill on right
  ctx.font = `500 24px ${fontFamily}`;
  const pillText = labels.brandTag;
  const pillTextW = ctx.measureText(pillText).width;
  const pillW = pillTextW + 44;
  const pillH = 48;
  const pillX = width - padX - pillW;
  const pillY = 76;
  drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 24);
  ctx.fillStyle = "rgba(83, 58, 253, 0.24)";
  ctx.fill();
  ctx.strokeStyle = "rgba(185, 185, 249, 0.35)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = "#e0e7ff";
  ctx.fillText(pillText, pillX + 22, pillY + 32);

  // 3. Year display + archetype headline
  ctx.fillStyle = "#ffffff";
  ctx.font = `300 124px ${fontFamily}`;
  ctx.fillText(String(data.year), padX, 258);

  ctx.fillStyle = "rgba(255, 255, 255, 0.72)";
  ctx.font = `400 32px ${fontFamily}`;
  ctx.fillText(truncateText(ctx, labels.archetypeTitle, contentW), padX, 314);

  // 4. Primary Hero Panel (Ending Balance & Total Savings)
  const heroY = 360;
  const heroH = 264;
  drawRoundedRect(ctx, padX, heroY, contentW, heroH, 24);
  ctx.fillStyle = "rgba(255, 255, 255, 0.06)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Divider inside hero panel
  const midX = padX + contentW / 2;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.1)";
  ctx.beginPath();
  ctx.moveTo(midX, heroY + 36);
  ctx.lineTo(midX, heroY + heroH - 36);
  ctx.stroke();

  // Left: Ending Balance
  ctx.fillStyle = "rgba(255, 255, 255, 0.62)";
  ctx.font = `500 24px ${fontFamily}`;
  ctx.fillText(labels.endingBalanceLabel, padX + 36, heroY + 62);

  ctx.fillStyle = "#ffffff";
  ctx.font = `300 58px ${fontFamily}`;
  ctx.fillText(
    truncateText(ctx, formatCurrency(data.endingBalance, locale), contentW / 2 - 64),
    padX + 36,
    heroY + 144
  );

  const deltaText = formatSignedCurrency(data.balanceDelta, locale);
  ctx.fillStyle =
    data.balanceDelta > 0
      ? "#6ee7b7"
      : data.balanceDelta < 0
        ? "#fda4af"
        : "rgba(255, 255, 255, 0.62)";
  ctx.font = `500 24px ${fontFamily}`;
  ctx.fillText(deltaText, padX + 36, heroY + 206);

  // Right: Total Savings + Savings Rate
  ctx.fillStyle = "rgba(255, 255, 255, 0.62)";
  ctx.font = `500 24px ${fontFamily}`;
  ctx.fillText(labels.totalSavingsLabel, midX + 36, heroY + 62);

  ctx.fillStyle =
    data.totalSavings > 0
      ? "#6ee7b7"
      : data.totalSavings < 0
        ? "#fda4af"
        : "#ffffff";
  ctx.font = `300 58px ${fontFamily}`;
  ctx.fillText(
    truncateText(ctx, formatSignedCurrency(data.totalSavings, locale), contentW / 2 - 64),
    midX + 36,
    heroY + 144
  );

  const rateDisplay =
    data.savingsRate !== null ? formatSavingsRate(data.savingsRate, locale) : "—";
  ctx.fillStyle = "rgba(255, 255, 255, 0.68)";
  ctx.font = `400 24px ${fontFamily}`;
  ctx.fillText(`${labels.savingsRateLabel}: ${rateDisplay}`, midX + 36, heroY + 206);

  // 5. 12-Month Rhythm Bars Card
  const chartY = 656;
  const chartH = 260;
  drawRoundedRect(ctx, padX, chartY, contentW, chartH, 24);
  ctx.fillStyle = "rgba(255, 255, 255, 0.05)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.11)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = "rgba(255, 255, 255, 0.68)";
  ctx.font = `500 24px ${fontFamily}`;
  ctx.fillText(labels.monthlyRhythmLabel, padX + 36, chartY + 52);

  const series = data.monthlySeries;
  const maxAbs = Math.max(1, ...series.map((point) => Math.abs(point.savings)));
  const hasNegatives = series.some((point) => point.savings < 0);
  const plotLeft = padX + 36;
  const plotRight = padX + contentW - 36;
  const plotTop = chartY + 80;
  const plotBottom = chartY + chartH - 54;
  const plotHeight = plotBottom - plotTop;
  const zeroY = hasNegatives ? plotTop + plotHeight * 0.66 : plotBottom;

  // Baseline
  ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(plotLeft, zeroY);
  ctx.lineTo(plotRight, zeroY);
  ctx.stroke();

  const barCount = Math.max(1, series.length);
  const slotW = (plotRight - plotLeft) / barCount;
  const barW = Math.min(44, slotW * 0.56);

  for (let i = 0; i < series.length; i++) {
    const point = series[i];
    const centerX = plotLeft + slotW * i + slotW / 2;
    const bx = centerX - barW / 2;
    const isBest = data.bestSavingsMonth?.month === point.month && point.savings > 0;
    const availableSpan = point.savings >= 0 ? zeroY - plotTop : plotBottom - zeroY;
    const rawBarH = (Math.abs(point.savings) / maxAbs) * Math.max(12, availableSpan - 6);
    const bh = point.savings === 0 ? 4 : Math.max(8, rawBarH);
    const by = point.savings >= 0 ? zeroY - bh : zeroY;

    drawRoundedRect(ctx, bx, by, barW, bh, 6);
    if (isBest) {
      ctx.fillStyle = "#7c6bff";
    } else if (point.savings > 0) {
      ctx.fillStyle = "rgba(110, 231, 183, 0.85)";
    } else if (point.savings < 0) {
      ctx.fillStyle = "rgba(253, 164, 175, 0.85)";
    } else {
      ctx.fillStyle = "rgba(255, 255, 255, 0.18)";
    }
    ctx.fill();

    // Month initial / short label
    const shortMonth = formatMonthName(point.month, locale, "short").replace(".", "");
    const label = shortMonth.slice(0, 3);
    ctx.fillStyle = isBest ? "#e0e7ff" : "rgba(255, 255, 255, 0.52)";
    ctx.font = `${isBest ? 600 : 400} 19px ${fontFamily}`;
    const lw = ctx.measureText(label).width;
    ctx.fillText(label, centerX - lw / 2, chartY + chartH - 20);
  }

  // 6. 2x2 Highlights Grid
  const gridY = 948;
  const gap = 24;
  const tileW = (contentW - gap) / 2;
  const tileH = 148;

  const tiles: Array<{ label: string; value: string; accent?: string; dotColor?: string }> = [
    {
      label: labels.bestMonthLabel,
      value: data.bestSavingsMonth
        ? `${formatMonthName(data.bestSavingsMonth.month, locale)} · ${formatSignedCurrency(data.bestSavingsMonth.savings, locale)}`
        : "—",
      accent: "#6ee7b7",
    },
    data.longestPositiveStreak
      ? {
          label: labels.streakLabel,
          value: labels.streakValue,
          accent: "#b9b9f9",
        }
      : {
          label: labels.positiveMonthsLabel,
          value: labels.positiveMonthsValue,
          accent: "#b9b9f9",
        },
    data.totalInvestment > 0
      ? {
          label: labels.investedLabel,
          value: formatCurrency(data.totalInvestment, locale),
          accent: "#b9b9f9",
        }
      : {
          label: labels.avgSavingsLabel,
          value: formatSignedCurrency(data.avgMonthlySavings, locale),
          accent: data.avgMonthlySavings >= 0 ? "#6ee7b7" : "#fda4af",
        },
    data.topTags[0]
      ? {
          label: labels.topTagLabel,
          value: `${data.topTags[0].tag.name} · ${formatCurrency(data.topTags[0].totalAmount, locale)}`,
          dotColor: TAG_COLORS[data.topTags[0].tag.color]?.text ?? "#b9b9f9",
        }
      : data.totalInterests > 0
        ? {
            label: labels.interestsLabel,
            value: formatCurrency(data.totalInterests, locale),
            accent: "#6ee7b7",
          }
        : {
            label: labels.incomeLabel,
            value: formatCurrency(data.totalIncome, locale),
            accent: "#ffffff",
          },
  ];

  tiles.forEach((tile, index) => {
    const col = index % 2;
    const row = Math.floor(index / 2);
    const tx = padX + col * (tileW + gap);
    const ty = gridY + row * (tileH + gap);

    drawRoundedRect(ctx, tx, ty, tileW, tileH, 20);
    ctx.fillStyle = "rgba(255, 255, 255, 0.05)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.1)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = "rgba(255, 255, 255, 0.58)";
    ctx.font = `500 22px ${fontFamily}`;
    ctx.fillText(truncateText(ctx, tile.label, tileW - 56), tx + 28, ty + 50);

    let valueX = tx + 28;
    let maxValW = tileW - 56;
    if (tile.dotColor) {
      ctx.beginPath();
      ctx.arc(valueX + 8, ty + 96, 8, 0, Math.PI * 2);
      ctx.fillStyle = tile.dotColor;
      ctx.fill();
      valueX += 26;
      maxValW -= 26;
    }

    ctx.fillStyle = tile.accent ?? "#ffffff";
    ctx.font = `400 32px ${fontFamily}`;
    ctx.fillText(truncateText(ctx, tile.value, maxValW), valueX, ty + 106);
  });

  // 7. Footer
  ctx.fillStyle = "rgba(255, 255, 255, 0.42)";
  ctx.font = `400 22px ${fontFamily}`;
  ctx.fillText(labels.footerBrand, padX, height - 42);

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
