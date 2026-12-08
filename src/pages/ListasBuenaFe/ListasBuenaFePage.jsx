import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  Camera,
  Check,
  Eye,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Pencil,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { db, generateSyncId } from '@/database/db';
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
import { guardarEquipo } from '@/services/equiposService';
import {
  eliminarListaBuenaFe,
  guardarListaBuenaFe,
  normalizarCuerpoTecnico,
  validarJugadores,
} from '@/services/listasService';
import { CATEGORIAS_OFICIALES, RAMAS_OFICIALES } from '@/utils/constants';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { EquipoDestinoCard } from './EquipoDestinoCard';
import { VisualPaperImportPanel } from './VisualPaperImportPanel';

const ACCEPT_ALL = '.xlsx,.xls,.csv,.pdf,.docx,.doc,image/*';

const ORIGIN_LABELS = {
  excel: { label: 'Excel', tone: 'success' },
  pdf: { label: 'PDF', tone: 'info' },
  word: { label: 'Word', tone: 'info' },
  foto: { label: 'Foto', tone: 'warning' },
  manual: { label: 'Manual', tone: 'neutral' },
};

function crearFilaJugadorVacia() {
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
  mode: 'idle',
  sourceType: '',
  fileName: '',
  sourceFile: null,
  sheetNames: [],
  workbook: null,
  sections: null,
  selectedSheet: '',
  rows: [],
  headerRowIndex: 0,
  mapping: crearMapeoVacio(),
};

const INITIAL_VISUAL = {
  images: [],
  activeImageIndex: 0,
  jugadores: [],
  cuerpoTecnico: [],
  ocrRunning: false,
  ocrProgress: null,
  ocrRawText: '',
  ocrWarnings: [],
  saveAttachment: true,
};

export function ListasBuenaFePage() {
  const torneos = useLiveQuery(() => db.torneos.toArray(), []) ?? [];
  const torneoActivo = torneos.find((t) => Boolean(t.activo)) ?? torneos[0] ?? null;

  const [torneoSeleccionadoId, setTorneoSeleccionadoId] = useState('');
  const torneoId = Number(torneoSeleccionadoId || torneoActivo?.id || 0);

  const equipos =
    useLiveQuery(
      () => (torneoId ? db.equipos.where('torneoId').equals(torneoId).toArray() : []),
      [torneoId]
    ) ?? [];

  const listas =
    useLiveQuery(
      () => (torneoId ? db.listasBuenaFe.where('torneoId').equals(torneoId).toArray() : []),
      [torneoId]
    ) ?? [];

  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);

  const [importState, setImportState] = useState(INITIAL_TABULAR);
  const [visualState, setVisualState] = useState(INITIAL_VISUAL);
  const [isDragging, setIsDragging] = useState(false);
  const [loadingFile, setLoadingFile] = useState(false);

  const [destinoEquipo, setDestinoEquipo] = useState({
    modo: 'nuevo',
    equipoExistenteId: '',
    nombreEquipo: '',
    categoria: CATEGORIAS_OFICIALES[0],
    rama: RAMAS_OFICIALES[0],
    localidad: '',
  });

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [attachmentPreview, setAttachmentPreview] = useState(null);

  useEffect(() => {
    if (!attachmentPreview) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') setAttachmentPreview(null);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [attachmentPreview]);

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

  const visualValidation = useMemo(() => {
    if (importState.mode !== 'visual') {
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
        errores: ['Agregue al menos un jugador en la nómina antes de guardar.'],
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
  }, [importState.mode, visualState.jugadores]);

  const resetImporter = () => {
    setImportState(INITIAL_TABULAR);
    setVisualState(INITIAL_VISUAL);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (cameraInputRef.current) cameraInputRef.current.value = '';
  };

  const prefillTeamNameFromFile = (fileName) => {
    const baseName = String(fileName ?? '')
      .replace(/\.[^.]+$/, '')
      .replace(/[_-]+/g, ' ')
      .trim();
    if (!baseName) return;
    setDestinoEquipo((prev) => ({
      ...prev,
      nombreEquipo: prev.nombreEquipo || baseName,
    }));
  };

  const processSelectedFiles = async (fileList) => {
    const files = Array.from(fileList ?? []).filter(Boolean);
    if (files.length === 0) return;

    const firstFile = files[0];
    const tipo = detectarTipoArchivo(firstFile);

    if (!tipo) {
      setFeedback({
        tone: 'danger',
        message:
          'Formato no compatible. Use Excel (.xlsx, .xls, .csv), PDF (.pdf), Word (.docx) o una foto (.jpg, .png, .webp).',
      });
      return;
    }

    setFeedback(null);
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

        setVisualState({
          ...INITIAL_VISUAL,
          images: processed,
          activeImageIndex: 0,
          jugadores: [crearFilaJugadorVacia(), crearFilaJugadorVacia(), crearFilaJugadorVacia()],
          cuerpoTecnico: [],
          saveAttachment: true,
        });

        prefillTeamNameFromFile(firstFile.name);
        setFeedback({
          tone: 'info',
          message:
            'Foto cargada. Podés tocar "Leer texto automáticamente (OCR)" o cargar/corregir los datos mirando la imagen al lado.',
        });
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

        setVisualState(INITIAL_VISUAL);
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
        prefillTeamNameFromFile(fileName);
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

        setVisualState(INITIAL_VISUAL);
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
        prefillTeamNameFromFile(result.fileName);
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
          setVisualState({
            ...INITIAL_VISUAL,
            images: result.images,
            activeImageIndex: 0,
            jugadores: [crearFilaJugadorVacia(), crearFilaJugadorVacia(), crearFilaJugadorVacia()],
            cuerpoTecnico: [],
            saveAttachment: true,
          });
          prefillTeamNameFromFile(result.fileName);
          setFeedback({
            tone: 'warning',
            message:
              'Este PDF parece estar escaneado o como imagen. Podés usar el lector OCR o transcribir la nómina mirando las páginas.',
          });
          return;
        }

        const firstSection = result.sheetNames[0];
        const { rows, suggestedHeaderIndex, suggestedMapping } = extraerFilasSeccion(
          result.sheets,
          firstSection
        );

        setVisualState(INITIAL_VISUAL);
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
        prefillTeamNameFromFile(result.fileName);
      }
    } catch (err) {
      setFeedback({
        tone: 'danger',
        message: err?.message || 'No se pudo analizar el archivo seleccionado.',
      });
    } finally {
      setLoadingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (cameraInputRef.current) cameraInputRef.current.value = '';
    }
  };

  const handleFileInputChange = (event) => {
    processSelectedFiles(event.target.files);
  };

  const handleDrop = (event) => {
    event.preventDefault();
    setIsDragging(false);
    processSelectedFiles(event.dataTransfer?.files);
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
      const suggestedMapping = targetRow
        ? sugerirMapeoColumnas(targetRow)
        : prev.mapping;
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

  const handleSwitchTabularToManualEdit = () => {
    if (!tabularPreview) return;
    setVisualState({
      ...INITIAL_VISUAL,
      images: [],
      jugadores:
        tabularPreview.jugadores.length > 0
          ? tabularPreview.jugadores
          : [crearFilaJugadorVacia()],
      cuerpoTecnico: tabularPreview.cuerpoTecnico,
      saveAttachment: false,
    });
    setImportState((prev) => ({
      ...prev,
      mode: 'visual',
    }));
  };

  const handleSwitchPdfToVisualOcr = async () => {
    if (!importState.sourceFile) return;
    setLoadingFile(true);
    setFeedback(null);
    try {
      const { renderizarPaginasPdfComoImagenes } = await import('@/imports/pdfParser');
      const { images } = await renderizarPaginasPdfComoImagenes(importState.sourceFile, 5);
      if (images.length === 0) {
        throw new Error('No se pudieron renderizar las páginas del PDF.');
      }
      setVisualState({
        ...INITIAL_VISUAL,
        images,
        activeImageIndex: 0,
        jugadores:
          tabularPreview?.jugadores?.length > 0
            ? tabularPreview.jugadores
            : [crearFilaJugadorVacia(), crearFilaJugadorVacia()],
        cuerpoTecnico: tabularPreview?.cuerpoTecnico ?? [],
        saveAttachment: true,
      });
      setImportState((prev) => ({
        ...prev,
        mode: 'visual',
      }));
    } catch (err) {
      setFeedback({
        tone: 'danger',
        message: err?.message || 'No se pudo convertir el PDF a imágenes.',
      });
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
      setFeedback({ tone: 'danger', message: 'No se pudo rotar la imagen.' });
    }
  };

  const handleRunOcr = async (highContrast) => {
    const current = visualState.images[visualState.activeImageIndex];
    if (!current) return;

    setFeedback(null);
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
        setFeedback({
          tone: 'warning',
          message:
            'El OCR leyó texto pero no pudo separar jugadores automáticamente. Revisá "Ver texto crudo detectado" o completá la tabla manualmente mirando la foto.',
        });
      } else {
        setFeedback({
          tone: 'success',
          message: `OCR completado: se detectaron ${parsed.jugadores.length} jugador(es) y ${parsed.cuerpoTecnico.length} oficial(es). Revisalos antes de guardar.`,
        });
      }
    } catch (err) {
      setVisualState((prev) => ({
        ...prev,
        ocrRunning: false,
        ocrProgress: null,
      }));
      setFeedback({
        tone: 'warning',
        message: err?.message || 'No se pudo completar el reconocimiento OCR.',
      });
    }
  };

  const activeErrors =
    importState.mode === 'tabular'
      ? tabularPreview?.errores ?? ['Cargue un archivo válido primero.']
      : visualValidation.errores;

  const canConfirmImport =
    importState.mode !== 'idle' && !saving && !visualState.ocrRunning && activeErrors.length === 0;

  const handleConfirmImport = async () => {
    if (!torneoId) {
      setFeedback({
        tone: 'danger',
        message: 'Primero debe crear o seleccionar un torneo activo.',
      });
      return;
    }

    if (activeErrors.length > 0) {
      setFeedback({
        tone: 'danger',
        message: activeErrors[0] || 'Corrija los errores antes de guardar.',
      });
      return;
    }

    const jugadoresFinal =
      importState.mode === 'tabular' ? tabularPreview.jugadores : visualValidation.jugadores;
    const cuerpoTecnicoFinal =
      importState.mode === 'tabular'
        ? tabularPreview.cuerpoTecnico
        : normalizarCuerpoTecnico(visualState.cuerpoTecnico);

    let archivoAdjunto = null;
    if (importState.mode === 'visual' && visualState.saveAttachment) {
      const img = visualState.images[visualState.activeImageIndex] ?? visualState.images[0];
      if (img?.dataUrl) {
        archivoAdjunto = {
          dataUrl: img.dataUrl,
          nombre: importState.fileName,
          mimeType: img.mimeType || 'image/jpeg',
          width: img.width,
          height: img.height,
        };
      }
    }

    setSaving(true);
    setFeedback(null);

    try {
      let equipoIdFinal = Number(destinoEquipo.equipoExistenteId);

      if (destinoEquipo.modo === 'nuevo') {
        const equipoCreado = await guardarEquipo({
          torneoId,
          nombre: destinoEquipo.nombreEquipo,
          categoria: destinoEquipo.categoria,
          rama: destinoEquipo.rama,
          localidad: destinoEquipo.localidad,
        });
        equipoIdFinal = equipoCreado.id;
      } else if (!equipoIdFinal) {
        throw new Error('Debe seleccionar un equipo existente.');
      }

      await guardarListaBuenaFe({
        torneoId,
        equipoId: equipoIdFinal,
        nombreArchivo: importState.fileName,
        tipoOrigen: importState.sourceType || 'manual',
        archivoAdjunto,
        jugadores: jugadoresFinal,
        cuerpoTecnico: cuerpoTecnicoFinal,
      });

      setFeedback({
        tone: 'success',
        message: `Lista de buena fe guardada con ${jugadoresFinal.length} jugador(es) y ${cuerpoTecnicoFinal.length} oficial(es).`,
      });

      resetImporter();
      setDestinoEquipo((prev) => ({
        ...prev,
        nombreEquipo: '',
        localidad: '',
      }));
    } catch (err) {
      setFeedback({
        tone: 'danger',
        message: err?.message || 'No se pudo guardar la lista importada.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteLista = async (lista) => {
    if (!window.confirm(`¿Eliminar la lista "${lista.nombreArchivo}"?`)) return;
    setFeedback(null);
    try {
      await eliminarListaBuenaFe(lista.id);
      setFeedback({ tone: 'info', message: 'Lista de buena fe eliminada.' });
    } catch (err) {
      setFeedback({ tone: 'danger', message: err?.message || 'No se pudo eliminar la lista.' });
    }
  };

  const equipoPorId = useMemo(() => {
    const map = new Map();
    equipos.forEach((e) => map.set(e.id, e));
    return map;
  }, [equipos]);

  const originInfo = ORIGIN_LABELS[importState.sourceType] ?? ORIGIN_LABELS.manual;

  return (
    <div className="page-stack">
      <AlertBanner
        tone={feedback?.tone}
        message={feedback?.message}
        onClose={() => setFeedback(null)}
      />

      {torneos.length === 0 ? (
        <AlertBanner
          tone="warning"
          message="No hay torneos cargados. Cree un torneo primero para poder asociar listas de buena fe."
        />
      ) : null}

      <section className="panel" aria-label="Importador de listas de buena fe">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Importador de listas de buena fe</h2>
            <p className="panel-subtitle">
              Admite Excel (.xlsx, .xls, .csv), PDF, Word (.docx) o foto de lista en papel
            </p>
          </div>
          <FileSpreadsheet size={18} color="var(--color-text-muted)" aria-hidden="true" />
        </div>

        <div className="panel-body page-stack">
          <div className="form-grid">
            <div className="form-field">
              <label htmlFor="import-torneo" className="form-label">
                Torneo destino
              </label>
              <select
                id="import-torneo"
                className="form-select"
                value={torneoId || ''}
                onChange={(e) => setTorneoSeleccionadoId(e.target.value)}
              >
                {torneos.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nombre} ({t.temporada}){t.activo ? ' · Activo' : ''}
                  </option>
                ))}
              </select>
            </div>

            {importState.mode === 'tabular' ? (
              <div className="form-field">
                <label htmlFor="import-sheet" className="form-label">
                  {importState.sourceType === 'pdf'
                    ? 'Página del PDF'
                    : importState.sourceType === 'word'
                      ? 'Tabla o sección del Word'
                      : 'Hoja del libro'}
                </label>
                <select
                  id="import-sheet"
                  className="form-select"
                  value={importState.selectedSheet}
                  onChange={(e) => handleSheetChange(e.target.value)}
                  disabled={importState.sheetNames.length === 0}
                >
                  {importState.sheetNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
          </div>

          <input
            ref={fileInputRef}
            id="import-file"
            type="file"
            accept={ACCEPT_ALL}
            multiple
            onChange={handleFileInputChange}
            style={{ display: 'none' }}
          />
          <input
            ref={cameraInputRef}
            id="import-camera"
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFileInputChange}
            style={{ display: 'none' }}
          />

          {importState.mode === 'idle' ? (
            <div
              className={`import-dropzone ${isDragging ? 'is-dragging' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
            >
              <Upload size={26} color="var(--color-accent)" aria-hidden="true" />
              <div>
                <strong style={{ fontSize: '0.96rem' }}>
                  {loadingFile
                    ? 'Analizando archivo...'
                    : 'Arrastrá una lista aquí o elegí cómo cargarla'}
                </strong>
                <p
                  style={{
                    margin: '4px 0 0',
                    fontSize: '0.84rem',
                    color: 'var(--color-text-secondary)',
                  }}
                >
                  Si entregan la lista en papel, sacale una foto directamente desde el celular o tablet.
                </p>
              </div>

              <div className="import-dropzone-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={loadingFile}
                >
                  <Upload size={16} />
                  <span>Seleccionar archivo o foto</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => cameraInputRef.current?.click()}
                  disabled={loadingFile}
                >
                  <Camera size={16} />
                  <span>Sacar foto (Cámara)</span>
                </button>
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
                  <ImageIcon size={13} /> Foto (JPG, PNG, WEBP)
                </span>
              </div>
            </div>
          ) : (
            <div className="loaded-file-bar">
              <div className="loaded-file-meta">
                <StatusBadge tone={originInfo.tone} label={originInfo.label} />
                <strong style={{ fontSize: '0.9rem' }}>{importState.fileName}</strong>
              </div>
              <div className="row-actions">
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
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={loadingFile || visualState.ocrRunning}
                >
                  <Upload size={14} />
                  <span>Cambiar archivo</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={resetImporter}
                  disabled={loadingFile || visualState.ocrRunning}
                >
                  <RotateCcw size={14} />
                  <span>Limpiar</span>
                </button>
              </div>
            </div>
          )}

          {importState.mode === 'tabular' && importState.rows.length > 0 ? (
            <>
              <div className="form-grid form-grid--3">
                <div className="form-field">
                  <label htmlFor="header-row-select" className="form-label">
                    Fila de encabezados
                  </label>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <select
                      id="header-row-select"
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
                      title="Detectar fila de encabezados automáticamente"
                    >
                      Auto
                    </button>
                  </div>
                </div>

                <div className="form-field">
                  <label htmlFor="map-apellido-nombre" className="form-label">
                    Columna Apellido y Nombre
                  </label>
                  <select
                    id="map-apellido-nombre"
                    className="form-select"
                    value={importState.mapping.apellidoNombreCol}
                    onChange={(e) => handleMappingChange('apellidoNombreCol', e.target.value)}
                  >
                    <option value={-1}>No usar (o usar columnas separadas)</option>
                    {columnOptions.map((c) => (
                      <option key={c.idx} value={c.idx}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label htmlFor="map-dorsal" className="form-label">
                    Columna Dorsal / Camiseta
                  </label>
                  <select
                    id="map-dorsal"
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
                  <label htmlFor="map-apellido" className="form-label">
                    Columna Apellido (si está separado)
                  </label>
                  <select
                    id="map-apellido"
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
                  <label htmlFor="map-nombre" className="form-label">
                    Columna Nombre (si está separado)
                  </label>
                  <select
                    id="map-nombre"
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
                  <label htmlFor="map-dni" className="form-label">
                    Columna DNI / Documento
                  </label>
                  <select
                    id="map-dni"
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
                  <label htmlFor="map-rol" className="form-label">
                    Columna Rol (DT / AT / PF / M)
                  </label>
                  <select
                    id="map-rol"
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
                  <label htmlFor="map-capitan" className="form-label">
                    Columna Capitán
                  </label>
                  <select
                    id="map-capitan"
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
                  <label htmlFor="map-libero" className="form-label">
                    Columna Líbero
                  </label>
                  <select
                    id="map-libero"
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

              <EquipoDestinoCard
                destinoEquipo={destinoEquipo}
                onChange={setDestinoEquipo}
                equipos={equipos}
              />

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
                            Vista previa de jugadores ({tabularPreview.jugadores.length})
                          </h3>
                          <p className="panel-subtitle">
                            Verifique dorsales, capitán y líbero antes de confirmar
                          </p>
                        </div>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={handleSwitchTabularToManualEdit}
                        >
                          <Pencil size={14} />
                          <span>Editar filas</span>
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
                          <p className="panel-subtitle">DT, AT, PF, Médico u otros responsables</p>
                        </div>
                      </div>
                      <div className="panel-body">
                        {tabularPreview.cuerpoTecnico.length === 0 ? (
                          <div className="empty-state">
                            No se detectaron oficiales técnicos en este archivo (puede agregarlos
                            manualmente o desde Equipos).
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

                        <div className="form-actions" style={{ marginTop: '18px' }}>
                          <button
                            type="button"
                            className="btn btn-primary"
                            onClick={handleConfirmImport}
                            disabled={!canConfirmImport}
                          >
                            <Check size={16} />
                            <span>Confirmar e importar lista</span>
                          </button>
                          {tabularPreview.errores.length > 0 ? (
                            <span style={{ fontSize: '0.82rem', color: 'var(--color-danger)' }}>
                              <AlertTriangle size={14} style={{ verticalAlign: 'middle' }} /> Corrija
                              los errores para guardar
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}
            </>
          ) : null}

          {importState.mode === 'visual' ? (
            <div className="page-stack">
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
                    jugadores:
                      typeof updater === 'function' ? updater(prev.jugadores) : updater,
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
                validationErrors={visualValidation.errores}
                validationWarnings={visualValidation.advertencias}
              />

              <EquipoDestinoCard
                destinoEquipo={destinoEquipo}
                onChange={setDestinoEquipo}
                equipos={equipos}
              />

              <div className="form-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleConfirmImport}
                  disabled={!canConfirmImport}
                >
                  <Check size={16} />
                  <span>Confirmar e importar lista</span>
                </button>
                {visualValidation.errores.length > 0 ? (
                  <span style={{ fontSize: '0.82rem', color: 'var(--color-danger)' }}>
                    <AlertTriangle size={14} style={{ verticalAlign: 'middle' }} />{' '}
                    {visualValidation.errores[0]}
                  </span>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      </section>

      <section className="panel" aria-label="Listas importadas">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Listas de buena fe guardadas ({listas.length})</h2>
            <p className="panel-subtitle">Disponibles para editar en Equipos y vincular en Partidos</p>
          </div>
        </div>
        <div className="panel-body">
          {listas.length === 0 ? (
            <div className="empty-state">No hay listas de buena fe registradas en este torneo.</div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Equipo</th>
                    <th>Categoría / Rama</th>
                    <th>Origen</th>
                    <th>Jugadores</th>
                    <th>Oficiales</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {listas.map((lista) => {
                    const eq = equipoPorId.get(lista.equipoId);
                    const badge = ORIGIN_LABELS[lista.tipoOrigen] ?? null;
                    return (
                      <tr key={lista.id}>
                        <td>
                          <strong>{eq?.nombre ?? 'Equipo no encontrado'}</strong>
                        </td>
                        <td>{eq ? `${eq.categoria} · ${eq.rama}` : '—'}</td>
                        <td>
                          <div className="row-actions">
                            {badge ? <StatusBadge tone={badge.tone} label={badge.label} /> : null}
                            <span>{lista.nombreArchivo || 'Carga manual'}</span>
                          </div>
                        </td>
                        <td className="tabular-nums">{lista.jugadores?.length ?? 0}</td>
                        <td className="tabular-nums">{lista.cuerpoTecnico?.length ?? 0}</td>
                        <td>
                          <div className="row-actions">
                            {lista.archivoAdjunto?.dataUrl ? (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() =>
                                  setAttachmentPreview({
                                    equipo: eq?.nombre ?? 'Equipo',
                                    ...lista.archivoAdjunto,
                                  })
                                }
                                title="Ver foto o respaldo cargado"
                              >
                                <Eye size={14} />
                                <span>Ver foto</span>
                              </button>
                            ) : null}
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => handleDeleteLista(lista)}
                              aria-label={`Eliminar lista de ${eq?.nombre ?? 'equipo'}`}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {attachmentPreview ? (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Respaldo visual de ${attachmentPreview.equipo}`}
          onClick={() => setAttachmentPreview(null)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="panel-header">
              <div>
                <h3 className="panel-title">Respaldo en papel · {attachmentPreview.equipo}</h3>
                <p className="panel-subtitle">{attachmentPreview.nombre || 'Foto adjunta'}</p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setAttachmentPreview(null)}
                aria-label="Cerrar vista de foto"
              >
                <X size={16} />
              </button>
            </div>
            <div className="modal-body">
              <img
                src={attachmentPreview.dataUrl}
                alt={`Foto de lista de buena fe de ${attachmentPreview.equipo}`}
              />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
