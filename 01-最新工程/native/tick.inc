// v0.7.0 confirmed tick for printed square glyphs. The square is page text, not a form control: the mark is a vector
// path inside the square, found again on the reopened copy by its bounds, and counted in the pixel-delta check.
void drawTick(Document& doc,J& w){
    Box b=box(w.at("rect"));double W=b.r-b.l,H=b.t-b.b;
    check(W>=4&&H>=4,"勾选框过小");
    auto o=FPDFPageObj_CreateNewPath(float(b.l+W*.2),float(b.b+H*.5));
    check(o,"创建勾选标记失败");
    bool ok=FPDFPath_LineTo(o,float(b.l+W*.42),float(b.b+H*.22))&&FPDFPath_LineTo(o,float(b.l+W*.82),float(b.b+H*.8))&&
        FPDFPageObj_SetStrokeColor(o,0,0,0,255)&&FPDFPageObj_SetStrokeWidth(o,float(max(.8,min(W,H)*.11)))&&FPDFPath_SetDrawMode(o,0,1);
    if(!ok){FPDFPageObj_Destroy(o);throw runtime_error("绘制勾选标记失败");}
    FPDFPage_InsertObject(doc.p,o);
    w["markBounds"]=bounds(o).json();
}
void verifyTick(FPDF_PAGE page,const J& w){
    Box b=box(w.at("markBounds"));int hits=0;
    for(int i=0;i<FPDFPage_CountObjects(page);i++){
        auto o=FPDFPage_GetObject(page,i);if(FPDFPageObj_GetType(o)!=FPDF_PAGEOBJ_PATH)continue;
        auto t=bounds(o);
        if(max({abs(t.l-b.l),abs(t.b-b.b),abs(t.r-b.r),abs(t.t-b.t)})<.3)hits++;
    }
    check(hits==1,"副本中勾选标记数量或位置异常");
}
