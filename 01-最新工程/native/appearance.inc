// A030: what the saved file really stores for a native text field's appearance (AP) and its fonts.
// Read by the C++ raw reader from the file bytes, never from PDFium's rendering, so it can be compared before/after a save.
namespace appear {
bool standardFont(string n){
    auto plus=n.find('+');if(plus==6)n=n.substr(7);
    for(auto s:{"Helvetica","Times","Courier","Symbol","ZapfDingbats","Arial","TimesNewRoman","CourierNew"})
        if(n.rfind(s,0)==0)return true;
    return false;
}
J fontInfo(raw::Doc& doc,const raw::P& font,const string& resName,const string& from){
    J f={{"resource",resName},{"from",from},{"baseFont",""},{"subtype",""},{"embedded",false},{"standard",false},{"readable",true}};
    if(!font||font->t!=raw::tDict){f["readable"]=false;f["note"]="字体字典无法读取";return f;}
    auto st=doc.at(font,"Subtype"),bf=doc.at(font,"BaseFont");
    if(st&&st->t==raw::tName)f["subtype"]=st->s;
    if(bf&&bf->t==raw::tName)f["baseFont"]=bf->s;
    raw::P desc;
    if(f["subtype"]=="Type0"){
        auto d=doc.at(font,"DescendantFonts");
        if(d&&d->t==raw::tArr&&!d->a.empty()){auto c=doc.res(d->a[0]);if(c&&c->t==raw::tDict)desc=doc.at(c,"FontDescriptor");}
        else {f["readable"]=false;f["note"]="Type0 字体缺少 DescendantFonts";}
    }else desc=doc.at(font,"FontDescriptor");
    if(desc&&desc->t==raw::tDict){
        for(auto k:{"FontFile","FontFile2","FontFile3"})if(desc->d.count(k))f["embedded"]=true;
    }
    f["standard"]=!f["embedded"].get<bool>()&&!desc&&standardFont(f["baseFont"]);
    return f;
}
J apOf(raw::Doc& doc,const raw::P& annot){
    J out={{"hasAP",false},{"fonts",J::array()},{"usedFonts",J::array()},{"readable",true},{"contentBytes",0}};
    try{
        auto ap=doc.at(annot,"AP");if(!ap||ap->t!=raw::tDict)return out;
        auto n=doc.at(ap,"N");
        if(n&&n->t==raw::tDict){auto as=doc.at(annot,"AS");if(as&&as->t==raw::tName)n=doc.at(n,as->s.c_str());}
        if(!n||n->t!=raw::tStream)return out;
        out["hasAP"]=true;
        auto data=doc.streamData(*n,doc.b);out["contentBytes"]=int(data.size());
        string text(data.begin(),data.end());
        static const regex re(R"(/([^\s/\[\]()<>]+)\s+[-+]?[0-9.]+\s+Tf)");
        set<string> used;
        for(sregex_iterator it(text.begin(),text.end(),re),e;it!=e;++it)used.insert((*it)[1].str());
        auto res=doc.at(n,"Resources");
        raw::P fonts=res?doc.at(res,"Font"):nullptr;
        raw::P drFonts;
        auto root=doc.at(doc.trailer,"Root");auto form=root?doc.at(root,"AcroForm"):nullptr;
        auto dr=form?doc.at(form,"DR"):nullptr;if(dr)drFonts=doc.at(dr,"Font");
        for(auto& name:used){
            out["usedFonts"].push_back(name);
            raw::P f=fonts?doc.at(fonts,name.c_str()):nullptr;string from="AP/Resources";
            if(!f&&drFonts){f=doc.at(drFonts,name.c_str());from="AcroForm/DR";}
            if(!f){out["fonts"].push_back({{"resource",name},{"from","none"},{"readable",false},{"embedded",false},{"standard",false},{"baseFont",""},{"subtype",""},{"note","AP 用到该字体名，但找不到字体资源"}});continue;}
            out["fonts"].push_back(fontInfo(doc,f,name,from));
        }
    }catch(const exception& e){out["readable"]=false;out["note"]=string("外观读取失败：")+e.what();}
    return out;
}
// One side (before or after) for one widget index of one page.
J side(Document& d,int page,int index){
    auto v=actions::view(d,page);
    if(!v.doc)return {{"hasAP",false},{"fonts",J::array()},{"usedFonts",J::array()},{"readable",false},{"note",v.why}};
    if(index<0||size_t(index)>=v.annots.size())return {{"hasAP",false},{"fonts",J::array()},{"usedFonts",J::array()},{"readable",false},{"note","控件序号与原始批注列表不一致"}};
    return apOf(*v.doc,v.annots[size_t(index)]);
}
bool hasCJK(const string& utf8){
    for(unsigned char c:utf8)if(c>=0xE2)return true;// 3-byte lead >= E2 covers U+2000.. CJK, kana, hangul, fullwidth
    return false;
}
long ink(const Raster& im,Box b){
    int L=max(0,int(ceil(b.l*2))),R=min(im.w,int(floor(b.r*2))),T=max(0,im.h-int(floor(b.t*2))),B=min(im.h,im.h-int(ceil(b.b*2)));
    long n=0;
    for(int y=T;y<B;y++)for(int x=L;x<R;x++){auto a=&im.rgb[3*(y*im.w+x)];if(min({a[0],a[1],a[2]})<160)n++;}
    return n;
}
string verdict(const J& after,bool cjk,string& reason){
    if(!after["readable"].get<bool>()){reason=after.value("note",string("无法读取外观"));return "unknown";}
    if(!after["hasAP"].get<bool>()){reason="保存后没有外观流（AP/N），阅读器将自行重绘，字体由设备决定";return "unknown";}
    if(after["fonts"].empty()){reason="外观流没有设置字体，无法判断";return "unknown";}
    bool anyNon=false,allEmb=true,anyStd=false,anyBad=false;string names;
    for(auto& f:after["fonts"]){
        if(!f["readable"].get<bool>()){anyBad=true;continue;}
        bool emb=f["embedded"],std_=f["standard"];
        if(!emb)allEmb=false;
        if(std_)anyStd=true;else if(!emb){anyNon=true;names+=f["baseFont"].get<string>()+" ";}
    }
    if(anyBad){reason="有字体资源无法读取，不能判断是否嵌入";return "unknown";}
    if(allEmb){reason="外观用到的字体均已嵌入";return "embedded";}
    if(anyNon){reason="外观引用未嵌入字体："+names+"。显示依赖打开设备上的同名/替代字体，跨设备可能字形不同";return "nonEmbedded";}
    if(anyStd){reason=cjk?"外观只用 PDF 标准字体，标准字体没有中文字形，需阅读器替代字体":"外观只用 PDF 标准 14 字体，由阅读器内置";return cjk?"nonEmbedded":"standard";}
    reason="无法归类";return "unknown";
}
}
