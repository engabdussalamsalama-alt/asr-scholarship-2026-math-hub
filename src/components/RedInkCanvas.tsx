import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { jsPDF } from 'jspdf';
import {
  Check,
  Columns2,
  Download,
  Eye,
  EyeOff,
  FileDown,
  Maximize2,
  Minimize2,
  MousePointerClick,
  Plus,
  RotateCw,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  EvaluationItem,
  NotebookPageData,
  RedInkAnnotation,
  RedInkAnnotationType,
} from '../types';
import { toBengaliDigits } from '../utils/bengali';

const RED_INK = '#D32F2F';

interface RenderPageOpts {
  page: NotebookPageData;
  annotations: RedInkAnnotation[];
  scoreBadges: Array<{
    questionRef: string;
    box_2d: [number, number, number, number];
    marksText: string;
  }>;
  totalBadgeText?: string;
}

function drawHandDrawnTick(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  lineWidth: number
) {
  ctx.save();
  ctx.strokeStyle = RED_INK;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x + w * 0.12, y + h * 0.56);
  ctx.quadraticCurveTo(x + w * 0.34, y + h * 0.78, x + w * 0.42, y + h * 0.86);
  ctx.quadraticCurveTo(x + w * 0.65, y + h * 0.44, x + w * 0.92, y + h * 0.14);
  ctx.stroke();
  ctx.restore();
}

function drawHandDrawnCross(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  lineWidth: number
) {
  ctx.save();
  ctx.strokeStyle = RED_INK;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x + w * 0.16, y + h * 0.16);
  ctx.quadraticCurveTo(x + w * 0.48, y + h * 0.52, x + w * 0.86, y + h * 0.86);
  ctx.moveTo(x + w * 0.84, y + h * 0.16);
  ctx.quadraticCurveTo(x + w * 0.48, y + h * 0.5, x + w * 0.14, y + h * 0.86);
  ctx.stroke();
  ctx.restore();
}

function renderAnnotatedPageToCanvas(opts: RenderPageOpts): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onerror = () => reject(new Error('খাতার ছবি লোড করা যায়নি।'));
    img.onload = () => {
      const w = img.naturalWidth || opts.page.width || 1000;
      const h = img.naturalHeight || opts.page.height || 1300;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('ক্যানভাস তৈরি করা যায়নি।'));
        return;
      }

      ctx.drawImage(img, 0, 0, w, h);

      const baseStroke = Math.max(3, Math.round(Math.min(w, h) * 0.0055));
      const fontSize = Math.max(16, Math.round(Math.min(w, h) * 0.025));

      for (const ann of opts.annotations) {
        const [ymin, xmin, ymax, xmax] = ann.box_2d;
        const bx = (xmin / 1000) * w;
        const by = (ymin / 1000) * h;
        const bw = Math.max(22, ((xmax - xmin) / 1000) * w);
        const bh = Math.max(22, ((ymax - ymin) / 1000) * h);

        if (ann.type === 'tick') {
          drawHandDrawnTick(ctx, bx, by, Math.min(bw, 74), Math.min(bh, 74), baseStroke);
        } else if (ann.type === 'cross') {
          drawHandDrawnCross(ctx, bx, by, Math.min(bw, 70), Math.min(bh, 70), baseStroke);
        } else if (ann.type === 'underline') {
          ctx.save();
          ctx.strokeStyle = RED_INK;
          ctx.lineWidth = baseStroke;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(bx, by + bh * 0.9);
          ctx.quadraticCurveTo(bx + bw * 0.5, by + bh * 0.96, bx + bw, by + bh * 0.88);
          ctx.stroke();
          ctx.restore();
        } else if (ann.type === 'circle') {
          ctx.save();
          ctx.strokeStyle = RED_INK;
          ctx.lineWidth = baseStroke;
          ctx.beginPath();
          ctx.ellipse(
            bx + bw / 2,
            by + bh / 2,
            bw / 2,
            bh / 2,
            -0.06,
            0,
            Math.PI * 2
          );
          ctx.stroke();
          ctx.restore();
        }

        if (ann.text && (ann.type === 'margin_note' || ann.type === 'underline' || ann.type === 'circle')) {
          ctx.save();
          ctx.font = `bold ${Math.round(fontSize * 0.85)}px "Noto Sans Bengali", sans-serif`;
          const textW = Math.min(w * 0.45, ctx.measureText(ann.text).width + 18);
          const tx = Math.min(w - textW - 12, Math.max(10, bx));
          const ty = Math.min(h - fontSize - 14, Math.max(28, by - 8));
          ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
          ctx.fillRect(tx - 4, ty - fontSize, textW, fontSize + 10);
          ctx.strokeStyle = RED_INK;
          ctx.lineWidth = 1.5;
          ctx.strokeRect(tx - 4, ty - fontSize, textW, fontSize + 10);
          ctx.fillStyle = RED_INK;
          ctx.fillText(ann.text, tx + 4, ty, textW - 8);
          ctx.restore();
        }
      }

      // Per-question score badges
      for (const badge of opts.scoreBadges) {
        const [ymin, xmin, , xmax] = badge.box_2d;
        const bx = Math.min(w - 92, Math.max(12, ((xmax + xmin) / 2000) * w));
        const by = Math.max(36, (ymin / 1000) * h);
        ctx.save();
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.strokeStyle = RED_INK;
        ctx.lineWidth = 2.5;
        const label = `${badge.questionRef}: ${badge.marksText}`;
        ctx.font = `bold ${fontSize}px "Noto Sans Bengali", sans-serif`;
        const tw = ctx.measureText(label).width + 20;
        ctx.beginPath();
        ctx.roundRect(bx, by - fontSize - 6, tw, fontSize + 14, 12);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = RED_INK;
        ctx.fillText(label, bx + 10, by);
        ctx.restore();
      }

      // Top-right circled total marks on page 1
      if (opts.totalBadgeText) {
        const cx = w - 108;
        const cy = 92;
        ctx.save();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
        ctx.strokeStyle = RED_INK;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 78, 52, -0.08, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.font = `bold ${Math.round(fontSize * 1.15)}px "Noto Sans Bengali", sans-serif`;
        ctx.fillStyle = RED_INK;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(opts.totalBadgeText, cx, cy);
        ctx.restore();
      }

      resolve(canvas);
    };
    img.src = opts.page.imageDataUrl;
  });
}

export async function downloadSingleAnnotatedPagePng(opts: RenderPageOpts, fileName: string) {
  const canvas = await renderAnnotatedPageToCanvas(opts);
  const url = canvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
}

export async function downloadNotebookPdf(
  pages: NotebookPageData[],
  items: EvaluationItem[],
  studentAnnotations: RedInkAnnotation[] | undefined,
  totalObtained: number,
  totalMax: number,
  fileName: string
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'px', format: 'a4' });
  const pdfW = doc.internal.pageSize.getWidth();
  const pdfH = doc.internal.pageSize.getHeight();

  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    const pageAnns = studentAnnotations
      ? studentAnnotations.filter((a) => a.pageNumber === page.pageNumber)
      : items
          .filter((it) => it.pageNumber === page.pageNumber)
          .flatMap((it) => it.annotations || []);

    const scoreBadges = items
      .filter((it) => it.pageNumber === page.pageNumber && it.annotations?.length > 0)
      .map((it) => {
        const m =
          typeof it.teacherMarks === 'number'
            ? it.teacherMarks
            : typeof it.aiProposedMarks === 'number'
            ? it.aiProposedMarks
            : 0;
        return {
          questionRef: it.questionRef,
          box_2d: it.annotations[0].box_2d,
          marksText: `${toBengaliDigits(m)}/${toBengaliDigits(it.maxMarks)}`,
        };
      });

    const canvas = await renderAnnotatedPageToCanvas({
      page,
      annotations: pageAnns,
      scoreBadges,
      totalBadgeText:
        i === 0 ? `${toBengaliDigits(totalObtained)}/${toBengaliDigits(totalMax)}` : undefined,
    });

    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    if (i > 0) doc.addPage();
    const scale = Math.min(pdfW / canvas.width, pdfH / canvas.height);
    const dw = canvas.width * scale;
    const dh = canvas.height * scale;
    doc.addImage(dataUrl, 'JPEG', (pdfW - dw) / 2, (pdfH - dh) / 2, dw, dh);
  }

  doc.save(fileName);
}

/**
 * Cropped region preview around box_2d for fast verification queue cards
 */
export const AnnotatedSnippetPreview: React.FC<{
  page?: NotebookPageData;
  box_2d?: [number, number, number, number];
  verdict?: string;
}> = ({ page, box_2d, verdict }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!page?.imageDataUrl || !canvasRef.current) return;
    const img = new Image();
    img.onload = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const iw = img.naturalWidth || 800;
      const ih = img.naturalHeight || 1000;
      const [ymin, xmin, ymax, xmax] = box_2d || [100, 50, 480, 950];
      const padY = 85;
      const padX = 70;
      const sy = Math.max(0, ((ymin - padY) / 1000) * ih);
      const sx = Math.max(0, ((xmin - padX) / 1000) * iw);
      const ey = Math.min(ih, ((ymax + padY) / 1000) * ih);
      const ex = Math.min(iw, ((xmax + padX) / 1000) * iw);

      const sw = Math.max(120, ex - sx);
      const sh = Math.max(90, ey - sy);

      const targetW = 460;
      const targetH = Math.min(240, Math.max(115, Math.round((sh / sw) * targetW)));
      canvas.width = targetW;
      canvas.height = targetH;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);

      // Draw focus rectangle in red ink
      const rx = ((((xmin / 1000) * iw) - sx) / sw) * targetW;
      const ry = ((((ymin / 1000) * ih) - sy) / sh) * targetH;
      const rw = (((xmax - xmin) / 1000) * iw / sw) * targetW;
      const rh = (((ymax - ymin) / 1000) * ih / sh) * targetH;
      ctx.strokeStyle = RED_INK;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(rx, ry, Math.max(18, rw), Math.max(18, rh));

      if (verdict === 'correct') {
        drawHandDrawnTick(ctx, Math.max(4, rx - 6), Math.max(4, ry - 6), 34, 34, 3.5);
      } else if (verdict === 'wrong') {
        drawHandDrawnCross(ctx, Math.max(4, rx - 6), Math.max(4, ry - 6), 30, 30, 3.5);
      }
    };
    img.src = page.imageDataUrl;
  }, [page, box_2d, verdict]);

  if (!page) {
    return (
      <div className="rounded-xl bg-slate-100 dark:bg-slate-800 h-28 flex items-center justify-center text-xs text-slate-500">
        পৃষ্ঠার ছবি পাওয়া যায়নি
      </div>
    );
  }

  return (
    <canvas
      ref={canvasRef}
      className="w-full max-h-[220px] rounded-xl border border-slate-200 dark:border-slate-700 object-contain bg-white"
    />
  );
};

interface RedInkCanvasProps {
  pages: NotebookPageData[];
  items?: EvaluationItem[];
  staticAnnotations?: RedInkAnnotation[];
  totalMarksObtained: number;
  totalMaxMarks: number;
  editable?: boolean;
  onUpdateAnnotations?: (pageNumber: number, nextAnnotations: RedInkAnnotation[]) => void;
  fileNamePrefix?: string;
}

export const RedInkCanvas: React.FC<RedInkCanvasProps> = ({
  pages,
  items = [],
  staticAnnotations,
  totalMarksObtained,
  totalMaxMarks,
  editable = false,
  onUpdateAnnotations,
  fileNamePrefix = 'asr-khata',
}) => {
  const [activePageIdx, setActivePageIdx] = useState(0);
  const [showRedInk, setShowRedInk] = useState(true);
  const [sideBySide, setSideBySide] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [fullscreen, setFullscreen] = useState(false);

  // Interactive teacher editing tools
  const [selectedAnnId, setSelectedAnnId] = useState<string | null>(null);
  const [addTool, setAddTool] = useState<RedInkAnnotationType | null>(null);
  const [addNoteText, setAddNoteText] = useState('');
  const [addQuestionRef, setAddQuestionRef] = useState('');
  const [downloading, setDownloading] = useState(false);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragState = useRef<{
    annId: string;
    startX: number;
    startY: number;
    origBox: [number, number, number, number];
  } | null>(null);
  const pinchDistRef = useRef<number | null>(null);
  const panDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null
  );

  const page = pages[activePageIdx] || pages[0];

  useEffect(() => {
    if (activePageIdx >= pages.length) {
      setActivePageIdx(0);
    }
  }, [pages.length, activePageIdx]);

  const pageAnnotations = useMemo(() => {
    if (!page) return [];
    if (staticAnnotations) {
      return staticAnnotations.filter((a) => a.pageNumber === page.pageNumber);
    }
    return items
      .filter((it) => it.pageNumber === page.pageNumber)
      .flatMap((it) => it.annotations || []);
  }, [page, staticAnnotations, items]);

  const pageScoreBadges = useMemo(() => {
    if (!page) return [];
    return items
      .filter((it) => it.pageNumber === page.pageNumber)
      .map((it) => {
        const firstBox = it.annotations?.[0]?.box_2d || [60, 820, 110, 960];
        const m =
          typeof it.teacherMarks === 'number'
            ? it.teacherMarks
            : typeof it.aiProposedMarks === 'number'
            ? it.aiProposedMarks
            : 0;
        return {
          questionRef: it.questionRef,
          box_2d: firstBox as [number, number, number, number],
          marksText: `${toBengaliDigits(m)}/${toBengaliDigits(it.maxMarks)}`,
        };
      });
  }, [page, items]);

  const selectedAnn = useMemo(
    () => pageAnnotations.find((a) => a.id === selectedAnnId) || null,
    [pageAnnotations, selectedAnnId]
  );

  const clientToNormalized = useCallback((clientX: number, clientY: number): [number, number] => {
    const svg = svgRef.current;
    if (!svg) return [500, 500];
    const rect = svg.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1000, ((clientX - rect.left) / Math.max(1, rect.width)) * 1000));
    const ny = Math.max(0, Math.min(1000, ((clientY - rect.top) / Math.max(1, rect.height)) * 1000));
    return [Math.round(ny), Math.round(nx)];
  }, []);

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!editable || !addTool || !page || !onUpdateAnnotations) return;
    const [ny, nx] = clientToNormalized(e.clientX, e.clientY);
    const halfW = addTool === 'underline' ? 140 : addTool === 'circle' ? 100 : 45;
    const halfH = addTool === 'underline' ? 22 : addTool === 'circle' ? 55 : 45;
    const ymin = Math.max(0, ny - halfH);
    const xmin = Math.max(0, nx - halfW);
    const ymax = Math.min(1000, Math.max(ymin + 20, ny + halfH));
    const xmax = Math.min(1000, Math.max(xmin + 20, nx + halfW));

    const newAnn: RedInkAnnotation = {
      id: `t_ann_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      pageNumber: page.pageNumber,
      type: addTool,
      box_2d: [ymin, xmin, ymax, xmax],
      text: addTool === 'margin_note' ? addNoteText.trim() || 'শিক্ষকের মন্তব্য' : addNoteText.trim(),
      questionRef: addQuestionRef.trim() || page.questionRefs[0] || 'মন্তব্য',
      source: 'teacher',
    };
    onUpdateAnnotations(page.pageNumber, [...pageAnnotations, newAnn]);
    setSelectedAnnId(newAnn.id);
    setAddTool(null);
  };

  const handlePointerDownAnnotation = (
    e: React.PointerEvent<SVGGElement>,
    ann: RedInkAnnotation
  ) => {
    if (!editable) return;
    e.stopPropagation();
    setSelectedAnnId(ann.id);
    dragState.current = {
      annId: ann.id,
      startX: e.clientX,
      startY: e.clientY,
      origBox: [...ann.box_2d] as [number, number, number, number],
    };
  };

  const handlePointerMoveSvg = (e: React.PointerEvent<SVGSVGElement>) => {
    if (dragState.current && editable && svgRef.current && page && onUpdateAnnotations) {
      const rect = svgRef.current.getBoundingClientRect();
      const dxNorm = ((e.clientX - dragState.current.startX) / Math.max(1, rect.width)) * 1000;
      const dyNorm = ((e.clientY - dragState.current.startY) / Math.max(1, rect.height)) * 1000;

      const [oy1, ox1, oy2, ox2] = dragState.current.origBox;
      const h = oy2 - oy1;
      const w = ox2 - ox1;
      const ny1 = Math.max(0, Math.min(1000 - h, Math.round(oy1 + dyNorm)));
      const nx1 = Math.max(0, Math.min(1000 - w, Math.round(ox1 + dxNorm)));
      const nextBox: [number, number, number, number] = [ny1, nx1, ny1 + h, nx1 + w];

      const nextList = pageAnnotations.map((a) =>
        a.id === dragState.current?.annId ? { ...a, box_2d: nextBox } : a
      );
      onUpdateAnnotations(page.pageNumber, nextList);
      return;
    }

    if (panDragRef.current) {
      setPan({
        x: panDragRef.current.origX + (e.clientX - panDragRef.current.startX),
        y: panDragRef.current.origY + (e.clientY - panDragRef.current.startY),
      });
    }
  };

  const handlePointerUpSvg = () => {
    dragState.current = null;
    panDragRef.current = null;
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      if (pinchDistRef.current !== null) {
        const delta = (dist - pinchDistRef.current) / 180;
        setZoom((z) => Math.max(0.75, Math.min(2.6, Number((z + delta).toFixed(2)))));
      }
      pinchDistRef.current = dist;
    }
  };

  const handleTouchEnd = () => {
    pinchDistRef.current = null;
  };

  const handleDeleteSelected = () => {
    if (!editable || !selectedAnnId || !page || !onUpdateAnnotations) return;
    onUpdateAnnotations(
      page.pageNumber,
      pageAnnotations.filter((a) => a.id !== selectedAnnId)
    );
    setSelectedAnnId(null);
  };

  const handleUpdateSelectedText = (text: string) => {
    if (!editable || !selectedAnnId || !page || !onUpdateAnnotations) return;
    onUpdateAnnotations(
      page.pageNumber,
      pageAnnotations.map((a) => (a.id === selectedAnnId ? { ...a, text } : a))
    );
  };

  const handleDownloadPng = async () => {
    if (!page) return;
    setDownloading(true);
    try {
      await downloadSingleAnnotatedPagePng(
        {
          page,
          annotations: pageAnnotations,
          scoreBadges: pageScoreBadges,
          totalBadgeText:
            page.pageNumber === 1
              ? `${toBengaliDigits(totalMarksObtained)}/${toBengaliDigits(totalMaxMarks)}`
              : undefined,
        },
        `${fileNamePrefix}-page-${page.pageNumber}.png`
      );
    } finally {
      setDownloading(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (pages.length === 0) return;
    setDownloading(true);
    try {
      await downloadNotebookPdf(
        pages,
        items,
        staticAnnotations,
        totalMarksObtained,
        totalMaxMarks,
        `${fileNamePrefix}.pdf`
      );
    } finally {
      setDownloading(false);
    }
  };

  if (!page) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-700 p-8 text-center text-sm text-slate-500">
        খাতার কোনো পৃষ্ঠা পাওয়া যায়নি।
      </div>
    );
  }

  const renderCanvasSheet = (withRedInk: boolean, label?: string) => (
    <div className="flex flex-col gap-1.5 flex-1 min-w-0">
      {label && (
        <p className="text-xs font-bold text-slate-600 dark:text-slate-300 text-center">{label}</p>
      )}
      <div
        className="relative overflow-auto rounded-2xl border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-950 flex items-center justify-center min-h-[340px] max-h-[75vh] touch-none select-none"
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        <div
          className="relative inline-block transition-transform duration-150"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom}) rotate(${rotation}deg)`,
            transformOrigin: 'center center',
          }}
        >
          <img
            src={page.imageDataUrl}
            alt={`খাতার পৃষ্ঠা ${toBengaliDigits(page.pageNumber)}`}
            className="max-w-full max-h-[72vh] object-contain block pointer-events-none select-none"
          />

          {withRedInk && (
            <svg
              ref={svgRef}
              viewBox="0 0 1000 1000"
              preserveAspectRatio="none"
              onClick={handleSvgClick}
              onPointerMove={handlePointerMoveSvg}
              onPointerUp={handlePointerUpSvg}
              onPointerDown={(e) => {
                if (zoom > 1 && !addTool) {
                  panDragRef.current = {
                    startX: e.clientX,
                    startY: e.clientY,
                    origX: pan.x,
                    origY: pan.y,
                  };
                }
              }}
              className={`absolute inset-0 w-full h-full ${
                editable && addTool ? 'cursor-crosshair' : editable ? 'cursor-grab' : ''
              }`}
            >
              {pageAnnotations.map((ann) => {
                const [ymin, xmin, ymax, xmax] = ann.box_2d;
                const w = Math.max(24, xmax - xmin);
                const h = Math.max(24, ymax - ymin);
                const isSelected = editable && selectedAnnId === ann.id;
                return (
                  <g
                    key={ann.id}
                    onPointerDown={(e) => handlePointerDownAnnotation(e, ann)}
                    style={{ cursor: editable ? 'move' : 'default' }}
                  >
                    {isSelected && (
                      <rect
                        x={xmin - 6}
                        y={ymin - 6}
                        width={w + 12}
                        height={h + 12}
                        rx={8}
                        fill="rgba(211, 47, 47, 0.08)"
                        stroke="#1d4ed8"
                        strokeWidth={3}
                        strokeDasharray="6 4"
                      />
                    )}

                    {ann.type === 'tick' && (
                      <path
                        d={`M ${xmin + w * 0.1} ${ymin + h * 0.56} Q ${xmin + w * 0.35} ${
                          ymin + h * 0.8
                        } ${xmin + w * 0.42} ${ymin + h * 0.88} Q ${xmin + w * 0.65} ${
                          ymin + h * 0.42
                        } ${xmin + w * 0.92} ${ymin + h * 0.14}`}
                        fill="none"
                        stroke={RED_INK}
                        strokeWidth={7}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    )}

                    {ann.type === 'cross' && (
                      <g stroke={RED_INK} strokeWidth={7} strokeLinecap="round">
                        <path
                          d={`M ${xmin + w * 0.16} ${ymin + h * 0.16} Q ${xmin + w * 0.5} ${
                            ymin + h * 0.5
                          } ${xmin + w * 0.86} ${ymin + h * 0.86}`}
                          fill="none"
                        />
                        <path
                          d={`M ${xmin + w * 0.84} ${ymin + h * 0.16} Q ${xmin + w * 0.5} ${
                            ymin + h * 0.5
                          } ${xmin + w * 0.14} ${ymin + h * 0.86}`}
                          fill="none"
                        />
                      </g>
                    )}

                    {ann.type === 'underline' && (
                      <path
                        d={`M ${xmin} ${ymax} Q ${(xmin + xmax) / 2} ${ymax + 12} ${xmax} ${ymax - 2}`}
                        fill="none"
                        stroke={RED_INK}
                        strokeWidth={6}
                        strokeLinecap="round"
                      />
                    )}

                    {ann.type === 'circle' && (
                      <ellipse
                        cx={(xmin + xmax) / 2}
                        cy={(ymin + ymax) / 2}
                        rx={w / 2}
                        ry={h / 2}
                        fill="none"
                        stroke={RED_INK}
                        strokeWidth={5.5}
                        transform={`rotate(-3 ${(xmin + xmax) / 2} ${(ymin + ymax) / 2})`}
                      />
                    )}

                    {ann.text && (
                      <g>
                        <rect
                          x={Math.min(720, Math.max(8, xmin))}
                          y={Math.max(10, ymin - 30)}
                          width={Math.min(340, Math.max(110, ann.text.length * 10.5))}
                          height={28}
                          rx={6}
                          fill="rgba(255,255,255,0.9)"
                          stroke={RED_INK}
                          strokeWidth={2}
                        />
                        <text
                          x={Math.min(720, Math.max(8, xmin)) + 8}
                          y={Math.max(10, ymin - 30) + 19}
                          fill={RED_INK}
                          fontSize="16"
                          fontWeight="700"
                        >
                          {ann.text.slice(0, 36)}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}

              {/* Per-question red score badges */}
              {pageScoreBadges.map((b, idx) => {
                const bx = Math.min(820, Math.max(20, b.box_2d[3] - 40));
                const by = Math.max(32, b.box_2d[0]);
                return (
                  <g key={`${b.questionRef}_${idx}`}>
                    <rect
                      x={bx}
                      y={by}
                      width={130}
                      height={34}
                      rx={14}
                      fill="rgba(255,255,255,0.94)"
                      stroke={RED_INK}
                      strokeWidth={3}
                    />
                    <text
                      x={bx + 65}
                      y={by + 22}
                      textAnchor="middle"
                      fill={RED_INK}
                      fontSize="17"
                      fontWeight="800"
                    >
                      {b.questionRef}: {b.marksText}
                    </text>
                  </g>
                );
              })}

              {/* Page 1 top-right circled total marks */}
              {page.pageNumber === 1 && (
                <g>
                  <ellipse
                    cx={895}
                    cy={75}
                    rx={82}
                    ry={48}
                    fill="rgba(255,255,255,0.95)"
                    stroke={RED_INK}
                    strokeWidth={5}
                    transform="rotate(-5 895 75)"
                  />
                  <text
                    x={895}
                    y={82}
                    textAnchor="middle"
                    fill={RED_INK}
                    fontSize="28"
                    fontWeight="800"
                  >
                    {toBengaliDigits(totalMarksObtained)}/{toBengaliDigits(totalMaxMarks)}
                  </text>
                </g>
              )}
            </svg>
          )}
        </div>
      </div>
    </div>
  );

  const innerContent = (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
        <div className="flex flex-wrap items-center gap-1.5">
          {pages.map((p, idx) => (
            <button
              key={p.pageId}
              type="button"
              onClick={() => {
                setActivePageIdx(idx);
                setSelectedAnnId(null);
              }}
              className={`min-h-[36px] px-3 rounded-xl text-xs font-bold ${
                idx === activePageIdx
                  ? 'bg-rose-700 text-white shadow-sm'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700'
              }`}
            >
              পৃষ্ঠা {toBengaliDigits(p.pageNumber)}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowRedInk((v) => !v)}
            className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-3 text-xs font-bold text-slate-800 dark:text-slate-100"
          >
            {showRedInk ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {showRedInk ? 'লাল দাগ লুকাও' : 'লাল দাগ দেখাও'}
          </button>

          <button
            type="button"
            onClick={() => setSideBySide((v) => !v)}
            className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border px-3 text-xs font-bold ${
              sideBySide
                ? 'bg-indigo-700 text-white border-indigo-700'
                : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5" />
            পাশাপাশি
          </button>

          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
            aria-label="জুম কমান"
            className="min-h-[36px] w-9 inline-flex items-center justify-center rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="text-xs font-bold tabular-nums px-1">
            {toBengaliDigits(Math.round(zoom * 100))}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
            aria-label="জুম বাড়ান"
            className="min-h-[36px] w-9 inline-flex items-center justify-center rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setRotation((r) => (r + 90) % 360)}
            title="ঘোরান"
            className="min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-2.5 text-xs font-bold"
          >
            <RotateCw className="w-3.5 h-3.5" />
            ঘোরান
          </button>

          <button
            type="button"
            onClick={handleDownloadPng}
            disabled={downloading}
            className="min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-2.5 text-xs font-bold"
          >
            <Download className="w-3.5 h-3.5" />
            PNG
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={downloading}
            className="min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-rose-700 text-white px-3 text-xs font-bold"
          >
            <FileDown className="w-3.5 h-3.5" />
            PDF ডাউনলোড
          </button>

          <button
            type="button"
            onClick={() => setFullscreen((f) => !f)}
            aria-label="পূর্ণ স্ক্রিন"
            className="min-h-[36px] w-9 inline-flex items-center justify-center rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
          >
            {fullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Teacher interactive red-ink editor bar */}
      {editable && (
        <div className="flex flex-wrap items-center gap-2 p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs">
          <span className="font-bold text-rose-900 dark:text-rose-200 flex items-center gap-1">
            <MousePointerClick className="w-4 h-4" />
            লাল দাগ সম্পাদনা:
          </span>
          {(
            [
              { id: 'tick', label: '✓ টিক' },
              { id: 'cross', label: '✗ ক্রস' },
              { id: 'underline', label: '— নিচে দাগ' },
              { id: 'circle', label: '◯ বৃত্ত' },
              { id: 'margin_note', label: 'মন্তব্য লিখুন' },
            ] as const
          ).map((tool) => (
            <button
              key={tool.id}
              type="button"
              onClick={() => setAddTool((curr) => (curr === tool.id ? null : tool.id))}
              className={`px-2.5 py-1.5 rounded-lg font-bold flex items-center gap-1 ${
                addTool === tool.id
                  ? 'bg-rose-700 text-white'
                  : 'bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-700 text-rose-800 dark:text-rose-200'
              }`}
            >
              <Plus className="w-3 h-3" />
              {tool.label}
            </button>
          ))}

          {addTool && (
            <div className="flex flex-wrap items-center gap-1.5 ml-1">
              <input
                type="text"
                value={addQuestionRef}
                onChange={(e) => setAddQuestionRef(e.target.value)}
                placeholder="প্রশ্ন (যেমন: C05-খ)"
                className="px-2 py-1 rounded-lg border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-900 w-32"
              />
              <input
                type="text"
                value={addNoteText}
                onChange={(e) => setAddNoteText(e.target.value)}
                placeholder="সংক্ষিপ্ত লাল মন্তব্য (ঐচ্ছিক)"
                className="px-2 py-1 rounded-lg border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-900 w-44"
              />
              <span className="font-bold text-rose-700 dark:text-rose-300">
                → ছবির ওপর যেখানে দাগ দেবেন সেখানে ক্লিক করুন
              </span>
            </div>
          )}

          {selectedAnn && (
            <div className="flex flex-wrap items-center gap-1.5 ml-auto bg-white dark:bg-slate-900 px-2.5 py-1 rounded-xl border border-rose-300">
              <span className="font-bold text-slate-700 dark:text-slate-200">
                নির্বাচিত ({selectedAnn.questionRef}):
              </span>
              <input
                type="text"
                value={selectedAnn.text}
                onChange={(e) => handleUpdateSelectedText(e.target.value)}
                placeholder="মন্তব্য..."
                className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-transparent text-xs w-36"
              />
              <button
                type="button"
                onClick={handleDeleteSelected}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-600 text-white font-bold"
              >
                <Trash2 className="w-3 h-3" />
                মুছুন
              </button>
            </div>
          )}
        </div>
      )}

      {/* Canvas View */}
      {sideBySide ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {renderCanvasSheet(false, 'মূল হাতে লেখা খাতা (অবিকৃত)')}
          {renderCanvasSheet(true, 'লাল কালির মূল্যায়নকৃত খাতা')}
        </div>
      ) : (
        renderCanvasSheet(showRedInk)
      )}
    </div>
  );

  if (fullscreen) {
    return (
      <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs p-3 sm:p-6 overflow-y-auto">
        <div className="max-w-6xl mx-auto rounded-3xl bg-white dark:bg-slate-900 p-4 sm:p-6 shadow-2xl space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              খাতার পূর্ণ পৃষ্ঠা পরিদর্শক
            </h3>
            <button
              type="button"
              onClick={() => setFullscreen(false)}
              className="tap-target rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-sm font-bold flex items-center gap-1"
            >
              <X className="w-4 h-4" />
              বন্ধ করুন
            </button>
          </div>
          {innerContent}
        </div>
      </div>
    );
  }

  return innerContent;
};

export const VerdictIconBadge: React.FC<{ verdict: string }> = ({ verdict }) => {
  if (verdict === 'correct') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-xs font-bold">
        <Check className="w-3.5 h-3.5" />
        সঠিক
      </span>
    );
  }
  if (verdict === 'partial') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-xs font-bold">
        আংশিক সঠিক
      </span>
    );
  }
  if (verdict === 'unreadable') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold">
        পড়া যায়নি
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 text-xs font-bold">
      <X className="w-3.5 h-3.5" />
      ভুল
    </span>
  );
};
