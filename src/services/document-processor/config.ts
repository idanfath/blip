export type GhostscriptConfig = {
  binary: string;
  timeoutMs: number;
};

export type PdfcpuConfig = {
  binary: string;
  timeoutMs: number;
};

export type LibreOfficeConfig = {
  binary: string;
  timeoutMs: number;
};

export type DocumentProcessorConfig = {
  ghostscript: GhostscriptConfig;
  libreoffice: LibreOfficeConfig;
  pdfcpu: PdfcpuConfig;
};

export const defaultGhostscriptConfig: GhostscriptConfig = {
  binary: "gs",
  timeoutMs: 30 * 60 * 1000,
};

export const defaultPdfcpuConfig: PdfcpuConfig = {
  binary: "pdfcpu",
  timeoutMs: 30 * 60 * 1000,
};

export const defaultLibreOfficeConfig: LibreOfficeConfig = {
  binary: "libreoffice",
  timeoutMs: 5 * 60 * 1000,
};
