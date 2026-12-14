import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Pencil,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { generateSyncId } from '@/database/db';
import {
  construirVistaPreviaImportacion,
  crearMapeoVacio,
  extraerFilasHoja,
  leerLibroExcel,
} from '@/imports/excelParser';
import {
  detectarFilaEncabezado,
  extraerFilasSeccion,
  sugerirMapeoColumnas,
} from '@/imports/tabularUtils';
import { normalizarCuerpoTecnico, validarJugadores } from '@/services/listasService';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { VisualPaperImportPanel } from './VisualPaperImportPanel';

const ACCEPT_ALL = '.xlsx,.xls,.csv,.pdf,.docx,.doc,image/*';

export const ORIGIN_LABELS = {
  excel: { label: 'Excel', tone: 'success' },
  pdf: { label: 'PDF', tone: 'info' },
  word: { label: 'Word', tone: 'info' },
  foto: { label: 'Foto', tone: 'warning' },
  manual: { label: 'Manual', tone: 'neutral' },
};

export function crearFilaJugadorVacia() {
  return {
    id: generateSyncId(),
    dorsal: '',
    apellidoNombre: '',
    dni: '',
    esCapitan: false,
    esLibero: false,
  };
}

function detectarTipoArchivo(file) {
  const name = String(file?.name ?? '').toLowerCase();
  const type = String(file?.type ?? '').toLowerCase();

  if (
    type.startsWith('image/') ||
    /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(name)
  ) {
    return 'foto';
  }
  if (type === 'application/pdf' || /\.pdf$/i.test(name)) {
    return 'pdf';
  }
  if (
    type.includes('wordprocessingml') ||
    type === 'application/msword' ||
    /\.(docx|doc)$/i.test(name)
  ) {
    return 'word';
  }
  if (
    type.includes('spreadsheet') ||
    type.includes('excel') ||
    type === 'text/csv' ||
    /\.(xlsx|xls|csv|ods)$/i.test(name)
  ) {
    return 'excel';
  }
  return null;
}

const INITIAL_TABULAR = {
  mode: 'manual', // 'manual' | 'tabular' | 'visual'
  sourceType: 'manual',
  fileName: 'Carga manual',
  sourceFile: null,
  sheetNames: [],
  workbook: null,
  sections: null,
  selectedSheet: '',
  rows: [],
  headerRowIndex: 0,
  mapping: crearMapeoVacio(),
};

/**
 * Componente centralizado de carga, importación (Excel, PDF, Word, Foto/OCR),
 * edición y consulta previa de una Lista de Buena Fe para un equipo específico.
 */
export function RosterLoaderEditor({
  equipoKey = 'new',
  initialJugadores = null,
  initialCuerpoTecnico = null,
  initialNombreArchivo = 'Carga manual',
  initialTipoOrigen = 'manual',
  initialArchivoAdjunto = null,
  confirmLabel = 'Guardar lista de buena fe',
  secondaryAction = null,
  saving = false,
  permitirListaVacia = false,
  onConfirm,
  onFeedback = null,
}) {
  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);

  const [importState, setImportState] = useState(() => ({
    ...INITIAL_TABULAR,
    sourceType: initialTipoOrigen || 'manual',
    fileName: initialNombreArchivo || 'Carga manual',
  }));

  const [visualState, setVisualState] = useState(() => ({
    images: initialArchivoAdjunto?.dataUrl ? [initialArchivoAdjunto] : [],
    activeImageIndex: 0,
    jugadores:
      initialJugadores && initialJugadores.length > 0
        ? JSON.parse(JSON.stringify(initialJugadores))
        : [crearFilaJugadorVacia(), crearFilaJugadorVacia(), crearFilaJugadorVacia()],
    cuerpoTecnico:
      initialCuerpoTecnico && initialCuerpoTecnico.length > 0
        ? JSON.parse(JSON.stringify(initialCuerpoTecnico))
        : [],
    ocrRunning: false,
    ocrProgress: null,
    ocrRawText: '',
    ocrWarnings: [],
    saveAttachment: Boolean(initialArchivoAdjunto?.dataUrl),
  }));

  const [showDropzone, setShowDropzone] = useState(
    () => !initialJugadores || initialJugadores.length === 0
  );
  const [isDragging, setIsDragging] = useState(false);
  const [loadingFile, setLoadingFile] = useState(false);
  const [localAlert, setLocalAlert] = useState(null);

  // Sincronizar cuando cambia el equipo seleccionado externamente
  useEffect(() => {
    const hasPlayers = Boolean(initialJugadores && initialJugadores.length > 0);
    const hasAttachment = Boolean(initialArchivoAdjunto?.dataUrl);
    setImportState({
      ...INITIAL_TABULAR,
      mode: hasAttachment ? 'visual' : 'manual',
      sourceType: initialTipoOrigen || 'manual',
      fileName: initialNombreArchivo || 'Carga manual',
    });
    setVisualState({
      images: hasAttachment ? [initialArchivoAdjunto] : [],
      activeImageIndex: 0,
      jugadores: hasPlayers
        ? JSON.parse(JSON.stringify(initialJugadores))
        : [crearFilaJugadorVacia(), crearFilaJugadorVacia(), crearFilaJugadorVacia()],
      cuerpoTecnico:
        initialCuerpoTecnico && initialCuerpoTecnico.length > 0
          ? JSON.parse(JSON.stringify(initialCuerpoTecnico))
          : [],
      ocrRunning: false,
      ocrProgress: null,
      ocrRawText: '',
      ocrWarnings: [],
      saveAttachment: hasAttachment,
    });
    setShowDropzone(!hasPlayers);
    setLocalAlert(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [equipoKey]);

  const notify = (tone, message) => {
    setLocalAlert({ tone, message });
    if (onFeedback) onFeedback({ tone, message });
  };

  const headerRow = importState.rows[importState.headerRowIndex] ?? [];

  const columnOptions = useMemo(
    () =>
      headerRow.map((cell, idx) => ({
        idx,
        label: cell ? `Col ${idx + 1}: ${cell}` : `Col ${idx + 1} (sin título)`,
      })),
    [headerRow]
  );

  const tabularPreview = useMemo(() => {
    if (importState.mode !== 'tabular' || importState.rows.length === 0) {
      return null;
    }
    return construirVistaPreviaImportacion({
      rows: importState.rows,
      headerRowIndex: importState.headerRowIndex,
      mapping: importState.mapping,
    });
  }, [importState.mode, importState.rows, importState.headerRowIndex, importState.mapping]);

  const manualOrVisualValidation = useMemo(() => {
    if (importState.mode === 'tabular') {
      return { jugadores: [], errores: [], advertencias: [] };
    }
    const nonEmpty = visualState.jugadores.filter(
      (j) =>
        String(j.apellidoNombre ?? '').trim() !== '' ||
        String(j.dorsal ?? '').trim() !== '' ||
        String(j.dni ?? '').trim() !== ''
    );

    if (nonEmpty.length === 0) {
      return {
        jugadores: [],
        errores: permitirListaVacia
          ? []
          : ['Agregue o importe al menos un jugador en la lista de buena fe antes de confirmar.'],
        advertencias: [],
      };
    }

    const { jugadores, errores } = validarJugadores(nonEmpty);
    const advertencias = [];
    if (jugadores.length > 14) {
      advertencias.push(
        `La lista contiene ${jugadores.length} jugadores; la planilla oficial estándar contempla hasta 14 casilleros.`
      );
    }
    return { jugadores, errores, advertencias };
  }, [importState.mode, visualState.jugadores, permitirListaVacia]);

  const resetToManual = () => {
    setImportState({
      ...INITIAL_TABULAR,
      mode: 'manual',
      sourceType: 'manual',
      fileName: 'Carga manual',
    });
    setVisualState((prev) => ({
      ...prev,
      images: [],
      ocrRunning: false,
      ocrProgress: null,
      ocrRawText: '',
      ocrWarnings: [],
      saveAttachment: false,
    }));
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (cameraInputRef.current) cameraInputRef.current.value = '';
  };

  const processSelectedFiles = async (fileList) => {
    const files = Array.from(fileList ?? []).filter(Boolean);
    if (files.length === 0) return;

    const firstFile = files[0];
    const tipo = detectarTipoArchivo(firstFile);

    if (!tipo) {
      notify(
        'danger',
        'Formato no compatible. Use Excel (.xlsx, .xls, .csv), PDF (.pdf), Word (.docx) o una foto (.jpg, .png, .webp).'
      );
      return;
    }

    setLocalAlert(null);
    setLoadingFile(true);

    try {
      if (tipo === 'foto') {
        const { procesarImagenParaLista } = await import('@/imports/imageOcrParser');
        const imageFiles = files.filter((f) => detectarTipoArchivo(f) === 'foto');
        const processed = await Promise.all(
          imageFiles.map((imgFile) => procesarImagenParaLista(imgFile))
        );

        setImportState({
          ...INITIAL_TABULAR,
          mode: 'visual',
          sourceType: 'foto',
          fileName:
            processed.length > 1
              ? `${processed[0].fileName} (+${processed.length - 1})`
              : processed[0].fileName,
          sourceFile: firstFile,
        });

        setVisualState((prev) => {
          const existingFilled = prev.jugadores.filter(
            (j) => j.apellidoNombre || j.dorsal || j.dni
          );
          return {
            ...prev,
            images: processed,
            activeImageIndex: 0,
            jugadores:
              existingFilled.length > 0
                ? existingFilled
                : [crearFilaJugadorVacia(), crearFilaJugadorVacia(), crearFilaJugadorVacia()],
            ocrRunning: false,
            ocrProgress: null,
            ocrRawText: '',
            ocrWarnings: [],
            saveAttachment: true,
          };
        });
        setShowDropzone(false);
        notify(
          'info',
          'Imagen adjuntada. Puede usar "Leer texto automáticamente (OCR)" o completar la nómina mirando la imagen.'
        );
        return;
      }

      if (tipo === 'excel') {
        const { fileName, sheetNames, workbook } = await leerLibroExcel(firstFile);
        if (sheetNames.length === 0) {
          throw new Error('El archivo Excel no contiene hojas legibles.');
        }

        const firstSheet = sheetNames[0];
        const { rows, suggestedHeaderIndex, suggestedMapping } = extraerFilasHoja(
          workbook,
          firstSheet
        );

        setImportState({
          mode: 'tabular',
          sourceType: 'excel',
          fileName,
          sourceFile: firstFile,
          sheetNames,
          workbook,
          sections: null,
          selectedSheet: firstSheet,
          rows,
          headerRowIndex: suggestedHeaderIndex,
          mapping: suggestedMapping,
        });
        setShowDropzone(false);
        return;
      }

      if (tipo === 'word') {
        const { leerDocumentoWord } = await import('@/imports/wordParser');
        const result = await leerDocumentoWord(firstFile);
        const firstSection = result.sheetNames[0];
        const { rows, suggestedHeaderIndex, suggestedMapping } = extraerFilasSeccion(
          result.sheets,
          firstSection
        );

        setImportState({
          mode: 'tabular',
          sourceType: 'word',
          fileName: result.fileName,
          sourceFile: firstFile,
          sheetNames: result.sheetNames,
          workbook: null,
          sections: result.sheets,
          selectedSheet: firstSection,
          rows,
          headerRowIndex: suggestedHeaderIndex,
          mapping: suggestedMapping,
        });
        setShowDropzone(false);
        return;
      }

      if (tipo === 'pdf') {
        const { leerDocumentoPdf } = await import('@/imports/pdfParser');
        const result = await leerDocumentoPdf(firstFile);

        if (result.kind === 'scanned-pdf') {
          setImportState({
            ...INITIAL_TABULAR,
            mode: 'visual',
            sourceType: 'pdf',
            fileName: result.fileName,
            sourceFile: firstFile,
          });
          setVisualState((prev) => ({
            ...prev,
            images: result.images,
            activeImageIndex: 0,
            jugadores: [crearFilaJugadorVacia(), crearFilaJugadorVacia(), crearFilaJugadorVacia()],
            saveAttachment: true,
          }));
          setShowDropzone(false);
          notify(
            'warning',
            'Este PDF está escaneado como imagen. Puede usar el lector OCR o transcribir la nómina mirando las páginas.'
          );
          return;
        }

        const firstSection = result.sheetNames[0];
        const { rows, suggestedHeaderIndex, suggestedMapping } = extraerFilasSeccion(
          result.sheets,
          firstSection
        );

        setImportState({
          mode: 'tabular',
          sourceType: 'pdf',
          fileName: result.fileName,
          sourceFile: firstFile,
          sheetNames: result.sheetNames,
          workbook: null,
          sections: result.sheets,
          selectedSheet: firstSection,
          rows,
          headerRowIndex: suggestedHeaderIndex,
          mapping: suggestedMapping,
        });
        setShowDropzone(false);
      }
    } catch (err) {
      notify('danger', err?.message || 'No se pudo analizar el archivo seleccionado.');
    } finally {
      setLoadingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (cameraInputRef.current) cameraInputRef.current.value = '';
    }
  };

  const handleSheetChange = (sheetName) => {
    if (importState.workbook) {
      const { rows, suggestedHeaderIndex, suggestedMapping } = extraerFilasHoja(
        importState.workbook,
        sheetName
      );
      setImportState((prev) => ({
        ...prev,
        selectedSheet: sheetName,
        rows,
        headerRowIndex: suggestedHeaderIndex,
        mapping: suggestedMapping,
      }));
      return;
    }

    if (importState.sections) {
      const { rows, suggestedHeaderIndex, suggestedMapping } = extraerFilasSeccion(
        importState.sections,
        sheetName
      );
      setImportState((prev) => ({
        ...prev,
        selectedSheet: sheetName,
        rows,
        headerRowIndex: suggestedHeaderIndex,
        mapping: suggestedMapping,
      }));
    }
  };

  const handleHeaderRowChange = (newIndex) => {
    const idx = Math.max(0, Number(newIndex) || 0);
    setImportState((prev) => {
      const targetRow = prev.rows[idx];
      const suggestedMapping = targetRow ? sugerirMapeoColumnas(targetRow) : prev.mapping;
      return {
        ...prev,
        headerRowIndex: idx,
        mapping: suggestedMapping,
      };
    });
  };

  const handleAutoDetectHeader = () => {
    setImportState((prev) => {
      const idx = detectarFilaEncabezado(prev.rows);
      const suggestedMapping = sugerirMapeoColumnas(prev.rows[idx] ?? []);
      return {
        ...prev,
        headerRowIndex: idx,
        mapping: suggestedMapping,
      };
    });
  };

  const handleMappingChange = (field, value) => {
    setImportState((prev) => ({
      ...prev,
      mapping: {
        ...prev.mapping,
        [field]: Number(value),
      },
    }));
  };

  const handleApplyTabularToEditable = () => {
    if (!tabularPreview) return;
    setVisualState((prev) => ({
      ...prev,
      images: [],
      jugadores:
        tabularPreview.jugadores.length > 0
          ? tabularPreview.jugadores
          : [crearFilaJugadorVacia()],
      cuerpoTecnico: tabularPreview.cuerpoTecnico,
      saveAttachment: false,
    }));
    setImportState((prev) => ({
      ...prev,
      mode: 'manual',
    }));
  };

  const handleSwitchPdfToVisualOcr = async () => {
    if (!importState.sourceFile) return;
    setLoadingFile(true);
    setLocalAlert(null);
    try {
      const { renderizarPaginasPdfComoImagenes } = await import('@/imports/pdfParser');
      const { images } = await renderizarPaginasPdfComoImagenes(importState.sourceFile, 5);
      if (images.length === 0) {
        throw new Error('No se pudieron renderizar las páginas del PDF.');
      }
      setVisualState((prev) => ({
        ...prev,
        images,
        activeImageIndex: 0,
        jugadores:
          tabularPreview?.jugadores?.length > 0
            ? tabularPreview.jugadores
            : [crearFilaJugadorVacia(), crearFilaJugadorVacia()],
        cuerpoTecnico: tabularPreview?.cuerpoTecnico ?? [],
        saveAttachment: true,
      }));
      setImportState((prev) => ({
        ...prev,
        mode: 'visual',
      }));
    } catch (err) {
      notify('danger', err?.message || 'No se pudo convertir el PDF a imágenes.');
    } finally {
      setLoadingFile(false);
    }
  };

  const handleRotateImage = async (degrees) => {
    const idx = visualState.activeImageIndex;
    const current = visualState.images[idx];
    if (!current) return;

    try {
      const { rotarImagenDataUrl } = await import('@/imports/imageOcrParser');
      const rotated = await rotarImagenDataUrl(current.dataUrl, degrees);
      setVisualState((prev) => ({
        ...prev,
        images: prev.images.map((img, i) => (i === idx ? { ...img, ...rotated } : img)),
      }));
    } catch {
      notify('danger', 'No se pudo rotar la imagen.');
    }
  };

  const handleRunOcr = async (highContrast) => {
    const current = visualState.images[visualState.activeImageIndex];
    if (!current) return;

    setLocalAlert(null);
    setVisualState((prev) => ({
      ...prev,
      ocrRunning: true,
      ocrProgress: { label: 'Iniciando motor OCR', progress: 5 },
    }));

    try {
      const { ejecutarOcrImagen } = await import('@/imports/imageOcrParser');
      const parsed = await ejecutarOcrImagen(current.dataUrl, {
        highContrast,
        onProgress: (prog) => {
          setVisualState((prev) => ({ ...prev, ocrProgress: prog }));
        },
      });

      setVisualState((prev) => {
        const existingFilledPlayers = prev.jugadores.filter(
          (j) =>
            String(j.apellidoNombre ?? '').trim() !== '' ||
            String(j.dorsal ?? '').trim() !== '' ||
            String(j.dni ?? '').trim() !== ''
        );

        const nextJugadores =
          parsed.jugadores.length > 0
            ? existingFilledPlayers.length > 0 && prev.images.length > 1
              ? [...existingFilledPlayers, ...parsed.jugadores]
              : parsed.jugadores
            : prev.jugadores.length > 0
              ? prev.jugadores
              : [crearFilaJugadorVacia()];

        const nextStaff =
          parsed.cuerpoTecnico.length > 0
            ? existingFilledPlayers.length > 0 && prev.images.length > 1
              ? [...prev.cuerpoTecnico, ...parsed.cuerpoTecnico]
              : parsed.cuerpoTecnico
            : prev.cuerpoTecnico;

        return {
          ...prev,
          ocrRunning: false,
          ocrProgress: null,
          ocrRawText: parsed.rawText,
          ocrWarnings: parsed.advertencias,
          jugadores: nextJugadores,
          cuerpoTecnico: nextStaff,
        };
      });

      if (parsed.jugadores.length === 0) {
        notify(
          'warning',
          'El OCR leyó texto pero no pudo separar jugadores automáticamente. Revise el texto detectado o cargue la tabla mirando la imagen.'
        );
      } else {
        notify(
          'success',
          `OCR completado: ${parsed.jugadores.length} jugador(es) y ${parsed.cuerpoTecnico.length} oficial(es) detectados.`
        );
      }
    } catch (err) {
      setVisualState((prev) => ({
        ...prev,
        ocrRunning: false,
        ocrProgress: null,
      }));
      notify('warning', err?.message || 'No se pudo completar el reconocimiento OCR.');
    }
  };

  const activeErrors =
    importState.mode === 'tabular'
      ? tabularPreview?.errores ?? ['Cargue o mapee un archivo válido.']
      : manualOrVisualValidation.errores;

  const jugadoresListos =
    importState.mode === 'tabular'
      ? tabularPreview?.jugadores ?? []
      : manualOrVisualValidation.jugadores;

  const staffListo =
    importState.mode === 'tabular'
      ? tabularPreview?.cuerpoTecnico ?? []
      : normalizarCuerpoTecnico(visualState.cuerpoTecnico);

  const canConfirm = !saving && !visualState.ocrRunning && activeErrors.length === 0;

  const handleConfirmClick = async () => {
    if (activeErrors.length > 0) {
      notify('danger', activeErrors[0]);
      return;
    }

    let archivoAdjunto = null;
    if (visualState.saveAttachment && visualState.images.length > 0) {
      const img = visualState.images[visualState.activeImageIndex] ?? visualState.images[0];
      if (img?.dataUrl) {
        archivoAdjunto = {
          dataUrl: img.dataUrl,
          nombre: importState.fileName || img.fileName || 'Respaldo adjunto',
          mimeType: img.mimeType || 'image/jpeg',
          width: img.width,
          height: img.height,
        };
      }
    }

    await onConfirm({
      jugadores: jugadoresListos,
      cuerpoTecnico: staffListo,
      nombreArchivo: importState.fileName || 'Carga manual',
      tipoOrigen: importState.sourceType || 'manual',
      archivoAdjunto,
    });
  };

  const originInfo = ORIGIN_LABELS[importState.sourceType] ?? ORIGIN_LABELS.manual;

  return (
    <div className="page-stack">
      {localAlert ? (
        <AlertBanner
          tone={localAlert.tone}
          message={localAlert.message}
          onClose={() => setLocalAlert(null)}
        />
      ) : null}

      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPT_ALL}
        multiple
        onChange={(e) => processSelectedFiles(e.target.files)}
        style={{ display: 'none' }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => processSelectedFiles(e.target.files)}
        style={{ display: 'none' }}
      />

      {/* Barra superior de método de carga (Importar archivo / Adjuntar foto / Manual) */}
      <div className="loaded-file-bar">
        <div className="loaded-file-meta">
          <StatusBadge tone={originInfo.tone} label={`Origen: ${originInfo.label}`} />
          <strong style={{ fontSize: '0.88rem' }}>{importState.fileName}</strong>
          <span style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)' }}>
            ({jugadoresListos.length} jugador{jugadoresListos.length === 1 ? '' : 'es'}
            {staffListo.length > 0 ? ` · ${staffListo.length} oficial(es)` : ''})
          </span>
        </div>

        <div className="row-actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => fileInputRef.current?.click()}
            disabled={loadingFile || visualState.ocrRunning}
          >
            <Upload size={14} />
            <span>Importar Excel / PDF / Word / Foto</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => cameraInputRef.current?.click()}
            disabled={loadingFile || visualState.ocrRunning}
          >
            <Camera size={14} />
            <span>Cámara</span>
          </button>
          {importState.mode === 'tabular' && importState.sourceType === 'pdf' ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleSwitchPdfToVisualOcr}
              disabled={loadingFile}
            >
              <ImageIcon size={14} />
              <span>Ver PDF como imagen / OCR</span>
            </button>
          ) : null}
          {importState.sourceType !== 'manual' ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={resetToManual}
              disabled={loadingFile || visualState.ocrRunning}
            >
              <RotateCcw size={14} />
              <span>Modo manual</span>
            </button>
          ) : null}
        </div>
      </div>

      {showDropzone && importState.mode === 'manual' ? (
        <div
          className={`import-dropzone ${isDragging ? 'is-dragging' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            processSelectedFiles(e.dataTransfer?.files);
          }}
        >
          <Upload size={24} color="var(--color-accent)" aria-hidden="true" />
          <div>
            <strong style={{ fontSize: '0.94rem' }}>
              {loadingFile
                ? 'Analizando archivo...'
                : 'Arrastre aquí una lista (Excel, PDF, Word o foto) o cargue los jugadores manualmente abajo'}
            </strong>
          </div>
          <div className="format-pills" aria-label="Formatos compatibles">
            <span className="format-pill">
              <FileSpreadsheet size={13} /> Excel / CSV
            </span>
            <span className="format-pill">
              <FileText size={13} /> PDF
            </span>
            <span className="format-pill">
              <FileText size={13} /> Word (.docx)
            </span>
            <span className="format-pill">
              <ImageIcon size={13} /> Foto / Papel con OCR
            </span>
          </div>
        </div>
      ) : null}

      {/* Modo Tabular (Excel / Word / PDF digital con mapeo de columnas) */}
      {importState.mode === 'tabular' && importState.rows.length > 0 ? (
        <div className="page-stack">
          <div className="panel" style={{ backgroundColor: '#fbfcfd' }}>
            <div className="panel-header">
              <div>
                <h3 className="panel-title">Mapeo de columnas del archivo</h3>
                <p className="panel-subtitle">
                  Verifique qué columna corresponde a cada dato antes de confirmar o editar filas
                </p>
              </div>
              {importState.sheetNames.length > 1 ? (
                <select
                  className="form-select form-select--compact"
                  style={{ width: 'auto' }}
                  value={importState.selectedSheet}
                  onChange={(e) => handleSheetChange(e.target.value)}
                  aria-label="Hoja o sección"
                >
                  {importState.sheetNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              ) : null}
            </div>
            <div className="panel-body form-grid form-grid--3">
              <div className="form-field">
                <label className="form-label">Fila de encabezados</label>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <select
                    className="form-select"
                    value={importState.headerRowIndex}
                    onChange={(e) => handleHeaderRowChange(e.target.value)}
                  >
                    {importState.rows.slice(0, 20).map((row, idx) => (
                      <option key={idx} value={idx}>
                        Fila {idx + 1}: {row.filter(Boolean).slice(0, 4).join(' | ') || '(vacía)'}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleAutoDetectHeader}
                  >
                    Auto
                  </button>
                </div>
              </div>

              <div className="form-field">
                <label className="form-label">Apellido y Nombre</label>
                <select
                  className="form-select"
                  value={importState.mapping.apellidoNombreCol}
                  onChange={(e) => handleMappingChange('apellidoNombreCol', e.target.value)}
                >
                  <option value={-1}>No usar (o columnas separadas)</option>
                  {columnOptions.map((c) => (
                    <option key={c.idx} value={c.idx}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-field">
                <label className="form-label">Dorsal / Camiseta</label>
                <select
                  className="form-select"
                  value={importState.mapping.dorsalCol}
                  onChange={(e) => handleMappingChange('dorsalCol', e.target.value)}
                >
                  <option value={-1}>Sin columna de dorsal</option>
                  {columnOptions.map((c) => (
                    <option key={c.idx} value={c.idx}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-field">
                <label className="form-label">Apellido (separado)</label>
                <select
                  className="form-select"
                  value={importState.mapping.apellidoCol}
                  onChange={(e) => handleMappingChange('apellidoCol', e.target.value)}
                >
                  <option value={-1}>No aplica</option>
                  {columnOptions.map((c) => (
                    <option key={c.idx} value={c.idx}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-field">
                <label className="form-label">Nombre (separado)</label>
                <select
                  className="form-select"
                  value={importState.mapping.nombreCol}
                  onChange={(e) => handleMappingChange('nombreCol', e.target.value)}
                >
                  <option value={-1}>No aplica</option>
                  {columnOptions.map((c) => (
                    <option key={c.idx} value={c.idx}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-field">
                <label className="form-label">DNI / Documento</label>
                <select
                  className="form-select"
                  value={importState.mapping.dniCol}
                  onChange={(e) => handleMappingChange('dniCol', e.target.value)}
                >
                  <option value={-1}>Sin columna DNI</option>
                  {columnOptions.map((c) => (
                    <option key={c.idx} value={c.idx}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-field">
                <label className="form-label">Rol (DT / AT / PF / M)</label>
                <select
                  className="form-select"
                  value={importState.mapping.rolCol}
                  onChange={(e) => handleMappingChange('rolCol', e.target.value)}
                >
                  <option value={-1}>Sin columna de rol</option>
                  {columnOptions.map((c) => (
                    <option key={c.idx} value={c.idx}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-field">
                <label className="form-label">Capitán</label>
                <select
                  className="form-select"
                  value={importState.mapping.capitanCol}
                  onChange={(e) => handleMappingChange('capitanCol', e.target.value)}
                >
                  <option value={-1}>Sin columna de capitán</option>
                  {columnOptions.map((c) => (
                    <option key={c.idx} value={c.idx}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-field">
                <label className="form-label">Líbero</label>
                <select
                  className="form-select"
                  value={importState.mapping.liberoCol}
                  onChange={(e) => handleMappingChange('liberoCol', e.target.value)}
                >
                  <option value={-1}>Sin columna de líbero</option>
                  {columnOptions.map((c) => (
                    <option key={c.idx} value={c.idx}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {tabularPreview ? (
            <div className="page-stack">
              {tabularPreview.errores.map((err) => (
                <AlertBanner key={err} tone="danger" message={err} />
              ))}
              {tabularPreview.advertencias.map((adv) => (
                <AlertBanner key={adv} tone="warning" message={adv} />
              ))}

              <div className="two-col-grid">
                <div className="panel">
                  <div className="panel-header">
                    <div>
                      <h3 className="panel-title">
                        Consulta previa de nómina ({tabularPreview.jugadores.length} jugadores)
                      </h3>
                      <p className="panel-subtitle">
                        Puede pasar a edición manual si desea corregir, agregar o quitar filas
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={handleApplyTabularToEditable}
                    >
                      <Pencil size={14} />
                      <span>Editar o quitar jugadores</span>
                    </button>
                  </div>
                  <div className="panel-body table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Dorsal</th>
                          <th>Apellido y Nombre</th>
                          <th>DNI</th>
                          <th>Marca</th>
                        </tr>
                      </thead>
                      <tbody>
                        {tabularPreview.jugadores.map((j) => (
                          <tr key={j.id}>
                            <td className="tabular-nums">{j.dorsal || '—'}</td>
                            <td>{j.apellidoNombre}</td>
                            <td className="tabular-nums">{j.dni || '—'}</td>
                            <td>
                              <div className="row-actions">
                                {j.esCapitan ? <StatusBadge tone="info" label="Capitán" /> : null}
                                {j.esLibero ? <StatusBadge tone="warning" label="Líbero" /> : null}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="panel">
                  <div className="panel-header">
                    <div>
                      <h3 className="panel-title">
                        Cuerpo técnico detectado ({tabularPreview.cuerpoTecnico.length})
                      </h3>
                      <p className="panel-subtitle">DT, AT, PF, Médico u otros oficiales</p>
                    </div>
                  </div>
                  <div className="panel-body">
                    {tabularPreview.cuerpoTecnico.length === 0 ? (
                      <div className="empty-state">
                        No se detectaron oficiales técnicos en este archivo (puede pulsar
                        &ldquo;Editar o quitar jugadores&rdquo; para agregarlos).
                      </div>
                    ) : (
                      <div className="table-wrap">
                        <table className="data-table">
                          <thead>
                            <tr>
                              <th>Rol</th>
                              <th>Apellido y Nombre</th>
                              <th>DNI</th>
                            </tr>
                          </thead>
                          <tbody>
                            {tabularPreview.cuerpoTecnico.map((ct) => (
                              <tr key={ct.id}>
                                <td>
                                  <StatusBadge tone="neutral" label={ct.rol} />
                                </td>
                                <td>{ct.apellidoNombre}</td>
                                <td className="tabular-nums">{ct.dni || '—'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        /* Modo Manual o Visual (con foto/OCR adjunta) */
        <VisualPaperImportPanel
          images={visualState.images}
          activeImageIndex={visualState.activeImageIndex}
          onSelectImageIndex={(idx) =>
            setVisualState((prev) => ({ ...prev, activeImageIndex: idx }))
          }
          onRotateImage={handleRotateImage}
          jugadores={visualState.jugadores}
          cuerpoTecnico={visualState.cuerpoTecnico}
          onChangeJugadores={(updater) =>
            setVisualState((prev) => ({
              ...prev,
              jugadores: typeof updater === 'function' ? updater(prev.jugadores) : updater,
            }))
          }
          onChangeCuerpoTecnico={(updater) =>
            setVisualState((prev) => ({
              ...prev,
              cuerpoTecnico:
                typeof updater === 'function' ? updater(prev.cuerpoTecnico) : updater,
            }))
          }
          ocrRunning={visualState.ocrRunning}
          ocrProgress={visualState.ocrProgress}
          ocrRawText={visualState.ocrRawText}
          ocrWarnings={visualState.ocrWarnings}
          onRunOcr={handleRunOcr}
          saveAttachment={visualState.saveAttachment}
          onToggleSaveAttachment={(checked) =>
            setVisualState((prev) => ({ ...prev, saveAttachment: checked }))
          }
          validationErrors={manualOrVisualValidation.errores}
          validationWarnings={manualOrVisualValidation.advertencias}
        />
      )}

      {/* Barra de confirmación final */}
      <div className="form-actions">
        {secondaryAction}
        <button
          type="button"
          className="btn btn-primary"
          onClick={handleConfirmClick}
          disabled={!canConfirm}
        >
          <Check size={16} />
          <span>{saving ? 'Guardando...' : confirmLabel}</span>
        </button>
        {activeErrors.length > 0 ? (
          <span style={{ fontSize: '0.82rem', color: 'var(--color-danger)' }}>
            <AlertTriangle size={14} style={{ verticalAlign: 'middle' }} /> {activeErrors[0]}
          </span>
        ) : null}
      </div>
    </div>
  );
}
