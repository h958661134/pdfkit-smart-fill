// P017: page and region classification from PDFium image objects, text-layer evidence and rendered pixels.
// This is layout evidence only. It is not OCR, it never reads picture content, and it grants no write permission.
namespace regions{
struct Img{Box rect;unsigned px=0,py=0;bool pixelOK=false;double ink=0;int visible=0,hidden=0;string type,basis;bool full=false;string layer;};
double inkRatio(const Raster& im,Box b){
    int L=max(0,int(floor(b.l*2))),R=min(im.w,int(ceil(b.r*2))),T=max(0,im.h-int(ceil(b.t*2))),B=min(im.h,im.h-int(floor(b.b*2)));
    if(R<=L||B<=T)return 0;
    long long total=0,ink=0;
    for(int y=T;y<B;y+=2)for(int x=L;x<R;x+=2){
        auto a=&im.rgb[3*(y*im.w+x)];total++;
        if(min({a[0],a[1],a[2]})<235)ink++;
    }
    return total?double(ink)/double(total):0;
}
double area(Box b){return max(0.,b.r-b.l)*max(0.,b.t-b.b);}
double round3(double v){return std::round(v*1000)/1000;}
J make(const string& id,const string& type,const string& label,Box b,const string& basis,J evidence){
    return {{"id",id},{"type",type},{"label",label},{"rect",b.json()},{"basis",basis},{"evidence",evidence}};
}
J classify(Page& p,FPDF_PAGE page,const Raster& img){
    vector<Img> images;vector<Box> hiddenText;int icons=0,nestedForms=0;bool incomplete=false;
    int count=FPDFPage_CountObjects(page);check(count<=20000,"对象过多");
    for(int i=0;i<count;i++){
        auto obj=FPDFPage_GetObject(page,i);int type=FPDFPageObj_GetType(obj);
        if(type==FPDF_PAGEOBJ_FORM){nestedForms++;incomplete=true;continue;}
        if(type==FPDF_PAGEOBJ_TEXT&&FPDFTextObj_GetTextRenderMode(obj)==FPDF_TEXTRENDERMODE_INVISIBLE)hiddenText.push_back(bounds(obj));
        if(type!=FPDF_PAGEOBJ_IMAGE)continue;
        if(images.size()>=200){incomplete=true;continue;}
        Img m;m.rect=bounds(obj);
        m.pixelOK=FPDFImageObj_GetImagePixelSize(obj,&m.px,&m.py)&&m.px>0&&m.py>0;
        images.push_back(m);
    }
    double pageArea=max(1.,p.width*p.height);
    auto hiddenAt=[&](double x,double y){for(auto& h:hiddenText)if(h.has(x,y,-1))return true;return false;};
    int scanLike=0,pictures=0,overlaps=0;bool hiddenLayer=false,visibleOverFull=false;
    for(auto& m:images){
        m.ink=inkRatio(img,m.rect);
        for(auto& g:p.glyphs){
            if(!m.rect.has(g.rect.x(),g.rect.y()))continue;
            if(hiddenAt(g.rect.x(),g.rect.y()))m.hidden++;else m.visible++;
        }
        double frac=area(m.rect)/pageArea;m.full=frac>=.8;
        double w=m.rect.r-m.rect.l,h=m.rect.t-m.rect.b;
        if(max(w,h)<=48||area(m.rect)<=2500){m.type="icon";m.basis="图像尺寸小于 48pt 或面积小于 2500pt²，按装饰小图处理";icons++;}
        else if(m.full){
            if(m.visible+m.hidden<=10){m.type="scanCandidate";m.basis="图像覆盖页面 80% 以上，且图像范围内可提取文字不超过 10 个";scanLike++;}
            else if(m.hidden>=m.visible*4){m.type="scanCandidate";m.layer="invisible";hiddenLayer=true;
                m.basis="整页图像上叠有不可见文字层（文字渲染模式 3），符合已做文字层的扫描件";scanLike++;}
            else{m.type="imageTextOverlap";m.basis="整页图像上同时有可见文字，可能是底图或带文字的扫描页";visibleOverFull=true;overlaps++;}
        }else if(m.visible+m.hidden>=8){m.type="imageTextOverlap";m.basis="局部图像范围内含 8 个以上文字，图文重叠";overlaps++;}
        else{m.type="picture";m.basis="局部图像，范围内几乎没有文字";pictures++;}
    }
    // Text blocks: merge visible runs line by line. Text sitting on a scan's invisible layer is reported under the scan.
    struct Blk{Box rect;int runs=0;};vector<Blk> blocks;
    vector<const Glyph*> order;for(auto& r:p.runs)order.push_back(&r);
    sort(order.begin(),order.end(),[](const Glyph* a,const Glyph* b){return a->rect.t>b->rect.t;});
    for(auto g:order){
        if(hiddenAt(g->rect.x(),g->rect.y()))continue;
        bool merged=false;
        for(auto& k:blocks)
            if(g->rect.l<k.rect.r+12&&g->rect.r>k.rect.l-12&&g->rect.t>k.rect.b-14&&g->rect.b<k.rect.t+14){
                k.rect={min(k.rect.l,g->rect.l),min(k.rect.b,g->rect.b),max(k.rect.r,g->rect.r),max(k.rect.t,g->rect.t)};k.runs++;merged=true;break;
            }
        if(!merged&&blocks.size()<300)blocks.push_back({g->rect,1});
        else if(!merged)incomplete=true;
    }
    J list=J::array();int n=0;
    static const map<string,string> names={{"picture","局部图片"},{"scanCandidate","扫描候选"},{"imageTextOverlap","图文重叠"},{"icon","装饰小图"}};
    for(auto& m:images){
        J ev={{"pageAreaRatio",round3(area(m.rect)/pageArea)},{"inkRatio",round3(m.ink)},{"visibleChars",m.visible},{"hiddenChars",m.hidden},
            {"pixelOK",m.pixelOK},{"fullPage",m.full}};
        if(m.pixelOK){
            ev["pixels"]={m.px,m.py};
            double w=m.rect.r-m.rect.l,h=m.rect.t-m.rect.b;
            ev["dpi"]=w>1&&h>1?round3((m.px/(w/72.)+m.py/(h/72.))/2):0;
        }
        if(!m.layer.empty())ev["textLayer"]=m.layer;
        list.push_back(make("r"+to_string(++n),m.type,names.at(m.type),m.rect,m.basis,ev));
    }
    for(auto& k:blocks){
        J over=J::array();
        for(size_t i=0;i<images.size();i++)if(images[i].type!="icon"&&k.rect.hits(images[i].rect))over.push_back(i);
        list.push_back(make("r"+to_string(++n),"text","文字",k.rect,over.empty()?"页面文字层的文字行，范围内无图像":"页面文字层的文字行，与图像范围重叠",
            {{"runs",k.runs},{"overlapsImages",over}}));
    }
    bool bigImages=pictures+overlaps+scanLike>0;
    string kind,basis;
    if(scanLike>0&&visibleOverFull==false){
        bool outside=false;for(auto& k:blocks){bool inside=false;for(auto& m:images)if(m.full&&m.rect.has(k.rect.x(),k.rect.y()))inside=true;if(!inside)outside=true;}
        if(hiddenLayer){kind="scanWithTextLayer";basis="整页图像 + 不可见文字层";}
        else if(outside||!blocks.empty()){kind="scanMixed";basis="整页图像候选，同时存在可见文字";}
        else{kind="scan";basis="整页图像且几乎没有文字层";}
    }else if(visibleOverFull){kind="textOverImage";basis="整页图像上叠有可见文字";}
    else if(bigImages){kind=blocks.empty()?"pictureOnly":"mixed";basis=blocks.empty()?"只有图片，没有文字层":"局部图片与文字共存";}
    else if(!blocks.empty()){kind="pureText";basis=icons?"文字页，另有装饰小图":"没有非装饰图像";}
    else{kind=icons?"decorativeOnly":"blank";basis=icons?"仅有装饰小图":"没有可见文字或图像对象";}
    J notes=J::array();
    if(nestedForms)notes.push_back("页面含 "+to_string(nestedForms)+" 个嵌套表单对象，其中的图像未枚举，分类不完整");
    if(incomplete&&!nestedForms)notes.push_back("对象数量超过展示上限，部分区域未列出");
    return {{"pageType",kind},{"basis",basis},{"regions",list},{"incomplete",incomplete},{"notes",notes},
        {"counts",{{"picture",pictures},{"scanCandidate",scanLike},{"imageTextOverlap",overlaps},{"icon",icons},{"text",int(blocks.size())}}},
        {"ocr",false},{"writeAuthorization",false},
        {"scope","仅依据 PDFium 图像对象、文字层与渲染像素；不做 OCR，不读取图片内容，不新增自动写入授权"}};
}
} // namespace regions
