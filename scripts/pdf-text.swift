// Extrai o texto de um PDF com o PDFKit do macOS (sem dependência extra). Uso: swift scripts/pdf-text.swift arquivo.pdf
import Foundation
import PDFKit
guard CommandLine.arguments.count > 1, let doc = PDFDocument(url: URL(fileURLWithPath: CommandLine.arguments[1])) else {
  FileHandle.standardError.write("não consegui abrir o PDF\n".data(using: .utf8)!)
  exit(1)
}
print(doc.string ?? "")
