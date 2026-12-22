// The host decodes the user's image into top-down RGB8. No paths or URLs.
Bytes unpackRGB(const string& src,size_t size){
    check(size&&src.size()==size/3*4,"图片数据长度错误");
    Bytes data;data.reserve(size);
    unsigned bits=0;int n=0;
    for(unsigned char c:src){
        int v=c>='A'&&c<='Z'?c-'A':c>='a'&&c<='z'?c-'a'+26:c>='0'&&c<='9'?c-'0'+52:c=='+'?62:c=='/'?63:-1;
        check(v>=0,"图片编码错误");
        bits=(bits<<6)|unsigned(v);n+=6;
        if(n>=8){n-=8;data.push_back((bits>>n)&255);}
    }
    check(data.size()==size,"图片解码失败");return data;
}
void queuePicture(J& f,const J& input,size_t& pixels){
    check(input.is_object()&&input.contains("kind")&&input["kind"]=="image"&&input.contains("width")&&input.contains("height")&&
        input.contains("rgb")&&input["rgb"].is_string()&&input["width"].is_number_integer()&&input["height"].is_number_integer(),"图片参数错误");
    auto width=input.at("width").get<int64_t>(),height=input.at("height").get<int64_t>();
    check(width>0&&height>0&&width<=2048&&height<=2048&&width*height<=2000000,"图片尺寸超限");
    check(input["rgb"].get_ref<const string&>().size()==size_t(width*height)*4,"图片数据长度错误");
    pixels+=size_t(width*height);check(pixels<=6000000,"图片总像素超限");
    f["image"]=input;f["text"]="[image]";
}
void embedPicture(Document& doc,J& w){
    auto& im=w.at("image");int width=im.at("width"),height=im.at("height");
    auto data=unpackRGB(im.at("rgb").get_ref<const string&>(),size_t(width)*height*3);
    Box b=box(w.at("rect"));double scale=min((b.r-b.l-4)/width,(b.t-b.b-4)/height);
    double dx=width*scale,dy=height*scale;
    check(dx>=2&&dy>=2,"图片区过小或比例过窄");
    Box dst{b.x()-dx/2,b.y()-dy/2,b.x()+dx/2,b.y()+dy/2};
    auto bm=FPDFBitmap_Create(width,height,0);check(bm,"图片内存不足");
    for(int y=0;y<height;y++){
        auto out=static_cast<unsigned char*>(FPDFBitmap_GetBuffer(bm))+FPDFBitmap_GetStride(bm)*y;
        auto in=data.data()+width*y*3;
        for(int x=0;x<width;x++,out+=4,in+=3){out[0]=in[2];out[1]=in[1];out[2]=in[0];out[3]=255;}
    }
    auto o=FPDFPageObj_NewImageObj(doc.d);
    bool ok=o&&FPDFImageObj_SetBitmap(&doc.p,1,o,bm)&&FPDFImageObj_SetMatrix(o,dx,0,0,dy,dst.l,dst.b);
    FPDFBitmap_Destroy(bm);
    if(!ok){if(o)FPDFPageObj_Destroy(o);throw runtime_error("插入图片失败");}
    FPDFPage_InsertObject(doc.p,o);w.erase("image");
    w["bounds"]=dst.json();w["imageSize"]={width,height};
}
void verifyPicture(FPDF_PAGE page,const J& w){
    Box b=box(w.at("bounds"));int hits=0;
    for(int i=0;i<FPDFPage_CountObjects(page);i++){
        auto o=FPDFPage_GetObject(page,i);if(FPDFPageObj_GetType(o)!=FPDF_PAGEOBJ_IMAGE)continue;
        auto t=bounds(o);unsigned width=0,height=0;
        if(max({abs(t.l-b.l),abs(t.b-b.b),abs(t.r-b.r),abs(t.t-b.t)})<.05&&
           FPDFImageObj_GetImagePixelSize(o,&width,&height)&&w.at("imageSize")==J::array({width,height}))hits++;
    }
    check(hits==1,"副本图片数量、位置或尺寸异常");
}
