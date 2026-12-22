void place(Document& doc,FPDF_FONT font,J& w,const J& options){
    if(!tryPlace(doc,font,w,options,true))throw runtime_error("文字在允许字号内放不下，请缩短内容");
}
void validateFormat(const J& opt){
    check(opt.is_object(),"样式无效");
    for(auto& it:opt.items()){
        auto k=it.key();const auto& v=it.value();
        if(k=="size")check(v.is_number_integer()&&v>=8&&v<=24,"字号应为 8 至 24");
        else if(k=="color")check(v.is_string(),"颜色无效");
        else if(k=="align")check(v=="left"||v=="right"||v=="center","对齐方式无效");
        else check((k=="fit"||k=="bold"||k=="italic"||k=="underline"||k=="wrap")&&v.is_boolean(),"未知样式或开关无效");
    }
}
// Try each size, preserving whole English words when possible. Use actual
// PDFium glyph bounds for each candidate and commit only after every row fits.
void placeStatic(Document& doc,FPDF_FONT font,J& w){
    const J& options=w.at("style");
    if(!options.value("wrap",false)){place(doc,font,w,options);return;}
    auto b=box(w.at("rect"));auto text=wide(w.at("text").get<string>());
    int maxSize=options.value("size",12);
    for(int pt=maxSize;pt>=(options.value("fit",true)?8:maxSize);--pt){
        J opt=options;opt["fit"]=false;opt["size"]=pt;
        if(tryPlace(doc,font,w,opt,true)){w["lines"]=1;return;}
        double pitch=pt*1.38+(opt.value("underline",false)?4:1);
        int capacity=int((b.t-b.b)/pitch);if(capacity<2)continue;
        vector<wstring> lines;
        size_t start=0;
        auto word=[](wchar_t c){return (c>='0'&&c<='9')||(c>='a'&&c<='z')||(c>='A'&&c<='Z');};
        while(start<text.size()&&int(lines.size())<capacity){
            size_t lo=start,hi=text.size();
            while(lo<hi){
                size_t mid=(lo+hi+1)/2;
                J probe={{"rect",Box{b.l,b.b,b.r-3,b.b+pitch}.json()},{"text",utf8(text.substr(start,mid-start))}};
                if(tryPlace(doc,font,probe,opt,false))lo=mid;else hi=mid-1;
            }
            if(lo==start)break;
            if(lo<text.size()&&word(text[lo])&&word(text[lo-1])){
                auto split=lo;while(split>start&&word(text[split-1]))--split;
                if(split>start)lo=split;
            }
            if(text.substr(start,lo-start).find_first_not_of(L' ')==wstring::npos)break;
            lines.push_back(text.substr(start,lo-start));start=lo;
        }
        if(start!=text.size())continue;
        double top=b.y()+pitch*lines.size()/2;
        J pieces=J::array();bool fits=true;
        for(auto& line:lines){
            J obj={{"rect",Box{b.l,top-pitch,b.r-3,top}.json()},{"text",utf8(line)}};
            if(!tryPlace(doc,font,obj,opt,false)){fits=false;break;}
            pieces.push_back(obj);top-=pitch;
        }
        if(!fits)continue;
        for(auto& obj:pieces)place(doc,font,obj,opt);
        w["pt"]=pt;w["lines"]=pieces.size();w["parts"]=std::move(pieces);return;
    }
    throw runtime_error("自动换行后高度或宽度不足，请缩短内容或扩大选框");
}
