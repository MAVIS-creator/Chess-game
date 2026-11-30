"""Synthetic author-owned PDF fixtures, never external books."""
import hashlib,json,shutil,subprocess,sys
from pathlib import Path
from pypdf import PdfWriter
from pypdf.generic import DictionaryObject,NameObject,DecodedStreamObject

def test_source_hash_rights_page_review_and_dedup(tmp_path):
    (tmp_path/'scripts').mkdir();(tmp_path/'server/cedar').mkdir(parents=True)
    source=Path(__file__).parents[1]/'scripts/prepare-coach-theory.py'
    script=tmp_path/'scripts/prepare-coach-theory.py';shutil.copy(source,script)
    pdf=tmp_path/'notes.pdf';writer=PdfWriter();page=writer.add_blank_page(600,800)
    font=DictionaryObject({NameObject('/Type'):NameObject('/Font'),NameObject('/Subtype'):NameObject('/Type1'),NameObject('/BaseFont'):NameObject('/Helvetica')})
    page[NameObject('/Resources')]=DictionaryObject({NameObject('/Font'):DictionaryObject({NameObject('/F1'):font})})
    content=DecodedStreamObject();text='Original Cedar test note about legal chess positions and careful analysis. '*12
    content.set_data(('BT /F1 12 Tf 10 700 Td ('+text+') Tj ET').encode());page[NameObject('/Contents')]=writer._add_object(content)
    writer.write(pdf);digest=hashlib.sha256(pdf.read_bytes()).hexdigest()
    doc={'path':'notes.pdf','title':'Synthetic notes','author':'Cedar test fixture','license':'Synthetic test text only','source_url':'https://example.invalid/fixture','rights_checked':True,'approved_pages':[1]}
    manifest=tmp_path/'manifest.json'
    def prepare(documents):
        manifest.write_text(json.dumps(documents));subprocess.run([sys.executable,str(script),str(manifest)],check=True,capture_output=True)
        return (tmp_path/'server/cedar/coachKnowledge.generated.js').read_text()
    assert 'pdf-' not in prepare([doc]),'changed/unreviewed source hash cannot publish'
    doc['reviewed_sha256']=digest
    valid=prepare([doc]);assert 'pdf-' in valid and digest in valid and '"reviewed": true' in valid
    assert prepare([doc,doc])==valid,'source duplication does not inflate passages'
    assert 'pdf-' not in prepare([{**doc,'approved_pages':[]}]),'rights declaration alone is insufficient'
    assert 'pdf-' not in prepare([{**doc,'rights_checked':False}])
