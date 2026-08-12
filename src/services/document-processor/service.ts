import type { GhostscriptProvider } from "./providers/ghostscript.ts";
import type { PdfcpuProvider } from "./providers/pdfcpu.ts";
import type {
  CompressPdfRequest,
  CompressPdfResult,
  MergePdfRequest,
  MergePdfResult,
  RotatePdfRequest,
  RotatePdfResult,
  SplitPdfRequest,
  SplitPdfResult,
} from "./types.ts";

export class DocumentProcessorService {
  constructor(
    readonly ghostscript: GhostscriptProvider,
    readonly pdfcpu: PdfcpuProvider,
  ) {}

  compress(request: CompressPdfRequest): Promise<CompressPdfResult> {
    return this.ghostscript.compress(request);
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
