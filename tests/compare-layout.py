"""Compare a downloaded converter PDF against a PDF exported directly by Word."""
import argparse
import sys
import pdfplumber
import pypdfium2 as pdfium
from PIL import ImageChops

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('word_pdf')
parser.add_argument('converted_pdf')
args = parser.parse_args()
exact = True
with pdfplumber.open(args.word_pdf) as ref, pdfplumber.open(args.converted_pdf) as out:
    rr, ro = pdfium.PdfDocument(args.word_pdf), pdfium.PdfDocument(args.converted_pdf)
    try:
        print(f'Pages: Word {len(ref.pages)}, converter {len(out.pages)}')
        exact = len(ref.pages) == len(out.pages)
        for n, (a, b) in enumerate(zip(ref.pages, out.pages)):
            aw, bw = a.extract_words(), b.extract_words()
            text_matches = [w['text'] for w in aw] == [w['text'] for w in bw]
            size_matches = (a.width, a.height) == (b.width, b.height)
            ia, ib = (doc[n].render(scale=2).to_pil().convert('RGB') for doc in (rr, ro))
            pixels_match = ia.size == ib.size and ImageChops.difference(ia, ib).getbbox() is None
            print(f'Page {n+1}: size match={size_matches}, text match={text_matches}, pixel match={pixels_match}')
            if text_matches and aw:
                for axis in ('x0', 'top'):
                    delta = max(abs(w[axis]-v[axis]) for w, v in zip(aw, bw))
                    print(f'  Maximum {axis} difference: {delta:.2f} pt')
            exact = exact and text_matches and size_matches and pixels_match
    finally:
        rr.close()
        ro.close()
sys.exit(0 if exact else 1)
