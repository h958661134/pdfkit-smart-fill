#pragma once
#include <vector>
#include "third_party/json.hpp"
namespace kit {
using J = nlohmann::json;
using Bytes = std::vector<unsigned char>;
// Trusted host supplies local request context. Serialize access to PDFium.
// A host which already manages PDFium lifetime should link the PDFium API
// directly, omit PDFKIT_DLL and skip boot()/finish().
void boot();
J process(J request, const Bytes& pdf);
// Zero-based page. full=false stops at a possible match before duplicate checks.
J probeForms(const Bytes& pdf, int currentPage=0, bool full=false);
void finish();
}
