#include "font.inc"
void strokeLine(FPDF_PAGE page,float x,float y,float X,float Y,int rgb=0,float width=.8f){
    auto path=FPDFPageObj_CreateNewPath(x,y);
    check(path&&FPDFPath_LineTo(path,X,Y)&&FPDFPageObj_SetStrokeWidth(path,width)&&
        FPDFPageObj_SetStrokeColor(path,rgb>>16,(rgb>>8)&255,rgb&255,255)&&FPDFPath_SetDrawMode(path,0,1),"路径创建失败");
    FPDFPage_InsertObject(page,path);
}
bool tryPlace(Document& doc,FPDF_FONT font,J& w,const J& options,bool commit){
    auto b=box(w["rect"]);auto s=wide(w["text"].get<string>());
    bool lab=options.value("lab",false);
    auto color=options.value("color",string("#000000"));
    check(color.size()==7&&color[0]=='#'&&color.find_first_not_of("0123456789abcdefABCDEF",1)==string::npos,"颜色无效");
    int rgb=stoi(color.substr(1),nullptr,16);
    int maxSize=options.value("size",12);check(maxSize>=8&&maxSize<=24,"字号超出范围");
    for(int size=maxSize;size>=(options.value("fit",true)?8:maxSize);size--){
        auto o=FPDFPageObj_CreateTextObj(doc.d,font,size);
        check(o&&FPDFText_SetText(o,reinterpret_cast<FPDF_WIDESTRING>(s.c_str())),"无法设置文字");
        int r=rgb>>16,g=(rgb>>8)&255,bl=rgb&255;
        check(FPDFPageObj_SetFillColor(o,r,g,bl,255),"设置颜色失败");
        bool bold=options.value("bold",false);
        check(FPDFPageObj_SetStrokeColor(o,r,g,bl,255)&&FPDFPageObj_SetStrokeWidth(o,size*(bold?.045f:.012f))&&
          FPDFTextObj_SetTextRenderMode(o,FPDF_TEXTRENDERMODE_FILL_STROKE),"字体描边失败");
        FS_MATRIX m{1,0,options.value("italic",false)?.21f:0.0f,1,0,0};
        check(FPDFPageObj_SetMatrix(o,&m),"文字矩阵无效");auto t=bounds(o);
        bool line=options.value("underline",false);
        auto align=options.value("align",string("left"));
        double dx=w.contains("anchorX")?w["anchorX"].get<double>()-t.x():
            align=="center"?b.x()-t.x():align=="right"?b.r-4-t.r:b.l+(lab?4:2.5)-t.l;
        m.e=float(dx);m.f=float(b.y()-t.y()+(line?1:0));
        check(FPDFPageObj_SetMatrix(o,&m),"落点无效");
        t=bounds(o);
        if(t.l<b.l+1||t.r>b.r-1||t.b<b.b+(line?4:1)||t.t>b.t-1){FPDFPageObj_Destroy(o);continue;}
        if(!commit){FPDFPageObj_Destroy(o);return true;}
        FPDFPage_InsertObject(doc.p,o);
        w["pt"]=size;w["bounds"]=t.json();
        if(line)strokeLine(doc.p,t.l,t.b-2,t.r,t.b-2,rgb,1);
        return true;
    }
    return false;
}
#include "wrap.inc"
#include "picture.inc"
#include "tick.inc"
void fillPage(Document& doc,Page& page,J& writes,FPDF_FONT font,const J& options){
    for(auto& w:writes){
        if(w["page"]!=page.index)continue;
        if(!doc.f){place(doc,font,w,options);continue;}
        auto s=wide(w["text"].get<string>());
        for(auto& widget:page.raw["widgets"])if(widget["name"]==w["id"]){
            auto a=FPDFPage_GetAnnot(doc.p,widget["index"].get<int>());
            check(a!=nullptr,"未找到控件");
            check(FORM_SetFocusedAnnot(doc.f,a),"控件聚焦失败");
            FORM_ReplaceSelection(doc.f,doc.p,reinterpret_cast<FPDF_WIDESTRING>(s.c_str()));
            check(FORM_ForceToKillFocus(doc.f)&&annotText(a,doc.f,1)==w["text"],"控件内容被截断");
            FPDFPage_CloseAnnot(a);break;
        }
    }
    if(!doc.f)check(FPDFPage_GenerateContent(doc.p),"页面内容生成失败");
}
bool blank(const Raster& img,Box b){
    int l=int(ceil(b.l*2))+3,r=int(floor(b.r*2))-3,top=img.h-int(floor(b.t*2))+3,bot=img.h-int(ceil(b.b*2))-3;
    if(l<0||r>img.w||top<0||bot>img.h||r<=l||bot<=top)return false;
    for(int y=top;y<bot;y++)for(int x=l;x<r;x++)
        if(memcmp(&img.rgb[3*(y*img.w+x)],&img.rgb[3*(top*img.w+l)],3))return false;
    return true;
}
string readText(FPDF_PAGE p,Box b){
    auto tp=FPDFText_LoadPage(p);check(tp,"读取写回结果失败");
    string result;
    for(int i=0;i<FPDFPage_CountObjects(p);i++){
        auto o=FPDFPage_GetObject(p,i);
        if(FPDFPageObj_GetType(o)!=FPDF_PAGEOBJ_TEXT)continue;
        auto t=bounds(o);
        if(!b.has(t.x(),t.y()))continue;
        wstring s;
        for(int j=0;j<FPDFText_CountChars(tp);j++){
            if(FPDFText_GetTextObject(tp,j)!=o||FPDFText_IsGenerated(tp,j)==1)continue;
            Box glyph;
            if(FPDFText_GetCharBox(tp,j,&glyph.l,&glyph.r,&glyph.b,&glyph.t)&&!b.has(glyph.x(),glyph.y()))continue;
            auto cp=FPDFText_GetUnicode(tp,j);if(cp>=32&&cp<=65535)s+=wchar_t(cp);
        }
        result+=utf8(s);
    }
    FPDFText_ClosePage(tp);return result;
}
void verify(Page& p,Document& re,const J& writes,const Raster& before,const Raster& after,J& checks,bool lab){
    check(before.w==after.w&&before.h==after.h,"页尺寸改变");
    struct Change {Box b;string id;int minX=INT_MAX,maxX=0,n=0;double anchor;};
    vector<Change> boxes;
    for(auto& w:writes)if(w["page"]==p.index){
        auto b=box(w["rect"]);string id=w["id"],t;
        if(re.f && (!w.contains("method") || w.at("method")=="widget")){
            for(auto& widget:p.raw["widgets"])if(w.contains("widgetIndex")?widget["index"]==w.at("widgetIndex"):widget["name"]==id){
                auto a=FPDFPage_GetAnnot(re.p,widget["index"].get<int>());
                check(a,"重开控件失败");t=verifyControl(re,a,w);FPDFPage_CloseAnnot(a);
            }
        }else if(w.contains("markBounds")){
            verifyTick(re.p,w);t="[mark]";checks["marks"][id]=w.at("markBounds");
        }else if(w.contains("imageSize")){
            verifyPicture(re.p,w);t="[image]";checks["images"][id]=w.at("bounds");
        }else if(w.contains("parts")){
            for(const auto& part:w.at("parts")){
                auto line=readText(re.p,box(part.at("rect")));
                check(line==part.at("text"),"重开后分行文字不符 "+id);t+=line;
            }
        }else t=readText(re.p,b);
        check(t==w["text"],"重开文字不一致 "+id);
        checks["reopenedText"][id]=t;
        boxes.push_back({b,id,INT_MAX,0,0,w.value("anchorX",-1.)});
    }
    int outside=0;
    for(int i=0;i<before.w*before.h;i++){
        if(memcmp(before.rgb.data()+3*i,after.rgb.data()+3*i,3)==0)continue;
        int x=i%before.w,y=before.h-1-i/before.w;
        bool found=lab&&Box{58,578,542,662}.has(x*.5,y*.5);
        for(auto& c:boxes)if(c.b.has((x+.5)/2,(y+.5)/2)){
            found=true;c.n++;c.minX=min(c.minX,x);c.maxX=max(c.maxX,x);break;
        }
        if(!found)outside++;
    }
    check(!outside,"写入区外像素发生变化 "+to_string(outside));
    for(auto& c:boxes){
        check(c.n>0,"重开后未显示 "+c.id);
        if(c.anchor>=0)check(abs((c.minX+c.maxX+1)/4.-c.anchor)<=2,"无框文字偏离列中心");
    }
    checks["pages"].push_back({{"page",p.index},{"renderer","PDFium"},{"outside",outside},{"count",boxes.size()}});
}

