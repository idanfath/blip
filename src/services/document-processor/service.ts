import type { GhostscriptProvider } from "./providers/ghostscript.ts";
import type { LibreOfficeProvider } from "./providers/libreoffice.ts";
import type { PdfcpuProvider } from "./providers/pdfcpu.ts";
import type {
  CompressPdfRequest,
  CompressPdfResult,
  ConvertOfficeDocumentRequest,
  ConvertOfficeDocumentResult,
  CreatePdfRequest,
  CreatePdfResult,
  ExtractPdfRequest,
  InspectPdfRequest,
  InspectPdfResult,
  PdfMetadataTransformResult,
  MergePdfRequest,
  MergePdfResult,
  PdfPageTransformResult,
  RemovePdfMetadataRequest,
  RemovePdfPagesRequest,
  ReorderPdfPagesRequest,
  RenderPdfRequest,
  RenderPdfResult,
  RotatePdfRequest,
  RotatePdfResult,
  SetPdfMetadataRequest,
  SplitPdfRequest,
  SplitPdfResult,
  ValidatePdfRequest,
  ValidatePdfResult,
} from "./types.ts";

export class DocumentProcessorService {
  constructor(
    readonly ghostscript: GhostscriptProvider,
    readonly libreoffice: LibreOfficeProvider,
    readonly pdfcpu: PdfcpuProvider,
  ) {}

  compress(request: CompressPdfRequest): Promise<CompressPdfResult> {
    return this.ghostscript.compress(request);
  }

  render(request: RenderPdfRequest): Promise<RenderPdfResult> {
    return this.ghostscript.render(request);
  }

  convertOfficeToPdf(
    request: ConvertOfficeDocumentRequest,
  ): Promise<ConvertOfficeDocumentResult> {
    return this.libreoffice.convertToPdf(request);
  }

  inspect(request: InspectPdfRequest): Promise<InspectPdfResult> {
    return this.pdfcpu.inspect(request);
  }

  metadata(request: InspectPdfRequest): Promise<InspectPdfResult> {
    return this.pdfcpu.inspect(request);
  }

  validate(request: ValidatePdfRequest): Promise<ValidatePdfResult> {
    return this.pdfcpu.validate(request);
  }

  setMetadata(
    request: SetPdfMetadataRequest,
  ): Promise<PdfMetadataTransformResult> {
    return this.pdfcpu.setMetadata(request);
  }

  removeMetadata(
    request: RemovePdfMetadataRequest,
  ): Promise<PdfMetadataTransformResult> {
    return this.pdfcpu.removeMetadata(request);
  }

  extract(request: ExtractPdfRequest): Promise<PdfPageTransformResult> {
    return this.pdfcpu.extract(request);
  }

  remove(request: RemovePdfPagesRequest): Promise<PdfPageTransformResult> {
    return this.pdfcpu.remove(request);
  }

  reorder(request: ReorderPdfPagesRequest): Promise<PdfPageTransformResult> {
    return this.pdfcpu.reorder(request);
  }

  create(request: CreatePdfRequest): Promise<CreatePdfResult> {
    return this.pdfcpu.create(request);
  }

  merge(request: MergePdfRequest): Promise<MergePdfResult> {
    return this.pdfcpu.merge(request);
  }

  split(request: SplitPdfRequest): Promise<SplitPdfResult> {
    return this.pdfcpu.split(request);
  }

  rotate(request: RotatePdfRequest): Promise<RotatePdfResult> {
    return this.pdfcpu.rotate(request);
  }
}
