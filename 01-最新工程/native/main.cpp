#define NOMINMAX
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <psapi.h>
#include <chrono>

#include <fcntl.h>
#include <io.h>
#include <iostream>
#include <string>
#include <set>
#include <map>
#include <memory>
#include <fstream>
#include <cmath>
#include <algorithm>
#include <vector>
#include <cctype>
#include <regex>
#include <cstring>
#include "pdfkit.h"
#define STB_IMAGE_WRITE_IMPLEMENTATION
#define STBI_WRITE_NO_STDIO
#include "stb_image_write.h"
#include "fpdfview.h"
#include "fpdf_text.h"
#include "fpdf_edit.h"
#include "fpdf_formfill.h"
#include "fpdf_annot.h"
#include "fpdf_save.h"
#include "fpdf_signature.h"

namespace kit {
using namespace std;


void check(bool ok,string message){if(!ok)throw runtime_error(message);}
#ifdef PDFKIT_DLL
#define PDFKIT_BIND(fn) static decltype(&::fn) fn=nullptr;
#include "imports.h"
#undef PDFKIT_BIND
void loadDLL(){
    wchar_t path[32768];
    check(GetFullPathNameW(L"vendor/pdfium-8057/bin/pdfium.dll",32768,path,nullptr)>0,"DLL path");
    auto h=LoadLibraryExW(path,nullptr,LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR|LOAD_LIBRARY_SEARCH_SYSTEM32);
    check(h,"PDFium 加载失败");
    #define PDFKIT_BIND(fn) fn=reinterpret_cast<decltype(fn)>(GetProcAddress(h,#fn));check(fn!=nullptr,#fn);
    #include "imports.h"
    #undef PDFKIT_BIND
}
#else
void loadDLL(){}
#endif
string utf8(const wstring& s){
    int n=WideCharToMultiByte(CP_UTF8,0,s.data(),int(s.size()),nullptr,0,nullptr,nullptr);
    string out(n,' ');WideCharToMultiByte(CP_UTF8,0,s.data(),int(s.size()),out.data(),n,nullptr,nullptr);return out;
}
wstring wide(const string& s){
    int n=MultiByteToWideChar(CP_UTF8,MB_ERR_INVALID_CHARS,s.data(),int(s.size()),nullptr,0);
    wstring out(n,L' ');MultiByteToWideChar(CP_UTF8,0,s.data(),int(s.size()),out.data(),n);return out;
}
string enc(const Bytes& b){
    static const char* abc="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    string s;s.reserve(4*((b.size()+2)/3));
    for(size_t i=0;i<b.size();i+=3){
        unsigned v=b[i]<<16;if(i+1<b.size())v|=b[i+1]<<8;if(i+2<b.size())v|=b[i+2];
        s+=abc[v>>18];s+=abc[v>>12&63];s+=i+1<b.size()?abc[v>>6&63]:'=';s+=i+2<b.size()?abc[v&63]:'=';
    }return s;
}
struct Box{
    double l=0,b=0,r=0,t=0;
    double x()const{return (l+r)/2;} double y()const{return (b+t)/2;}
    bool has(double X,double Y,double inset=0)const{return X>=l+inset&&X<=r-inset&&Y>=b+inset&&Y<=t-inset;}
    bool hits(Box q)const{return l<q.r&&r>q.l&&b<q.t&&t>q.b;}
    J json()const{return J::array({l,b,r,t});}
};
Box box(const J& v){return {v[0],v[1],v[2],v[3]};}
Box bounds(FPDF_PAGEOBJECT o){
    float l,b,r,t;check(FPDFPageObj_GetBounds(o,&l,&b,&r,&t),"对象边界不可读");return {l,b,r,t};
}
struct Raster{
    int w,h;Bytes rgb;
    explicit Raster(FPDF_PAGE p,FPDF_FORMHANDLE form){
        w=int(ceil(FPDF_GetPageWidthF(p)*2));h=int(ceil(FPDF_GetPageHeightF(p)*2));
        check(w>0&&h>0&&int64_t(w)*h<=20000000,"页面过大");
        auto bm=FPDFBitmap_Create(w,h,0);check(bm,"创建位图失败");
        FPDFBitmap_FillRect(bm,0,0,w,h,0xffffffff);
        FPDF_RenderPageBitmap(bm,p,0,0,w,h,0,FPDF_ANNOT);
        if(form)FPDF_FFLDraw(form,bm,p,0,0,w,h,0,FPDF_ANNOT);
        rgb.resize(w*h*3);
        for(int y=0;y<h;y++){
            auto src=(unsigned char*)FPDFBitmap_GetBuffer(bm)+y*FPDFBitmap_GetStride(bm);
            auto dst=rgb.data()+3*w*y;
            for(int x=0;x<w;x++,src+=4,dst+=3){dst[0]=src[2];dst[1]=src[1];dst[2]=src[0];}
        }
        FPDFBitmap_Destroy(bm);
    }
    string png()const{
        Bytes buf;
        auto add=[](void*ctx,void*ptr,int n){auto& v=*static_cast<Bytes*>(ctx);auto a=(unsigned char*)ptr;v.insert(v.end(),a,a+n);};
        check(stbi_write_png_to_func(add,&buf,w,h,3,rgb.data(),w*3),"PNG 失败");return enc(buf);
    }
};
struct Writer:FPDF_FILEWRITE{
    Bytes out;
    Writer(){version=1;WriteBlock=[](FPDF_FILEWRITE*s,const void* p,unsigned long n)->int{
        auto& o=static_cast<Writer*>(s)->out;auto b=(const unsigned char*)p;o.insert(o.end(),b,b+n);return 1;};}
};
#include "pdfraw.inc"
struct Document:FPDF_FORMFILLINFO{
    bool imported=false;int pageIndex=0;string restriction,documentRestriction;
    map<string,map<int,int>> occurrences;bool namesReady=false;
    const Bytes* source=nullptr;shared_ptr<raw::Doc> rawDoc;string rawWhy;bool rawTried=false;
    FPDF_DOCUMENT d=nullptr;FPDF_FORMHANDLE f=nullptr;FPDF_PAGE p=nullptr;
    Document(const Bytes& bytes):FPDF_FORMFILLINFO{} {
        source=&bytes;
        d=FPDF_LoadMemDocument64(bytes.data(),bytes.size(),nullptr);check(d,"PDFium 无法打开文档");
        version=1;
        FFI_GetPage=[](FPDF_FORMFILLINFO*s,FPDF_DOCUMENT,int i)->FPDF_PAGE{auto d=static_cast<Document*>(s);return i==d->pageIndex?d->p:nullptr;};
        FFI_GetCurrentPage=[](FPDF_FORMFILLINFO*s,FPDF_DOCUMENT){return static_cast<Document*>(s)->p;};
        FFI_Invalidate=[](FPDF_FORMFILLINFO*,FPDF_PAGE,double,double,double,double){};
        FFI_SetCursor=[](FPDF_FORMFILLINFO*,int){};
    }
    void init(bool custom=false){
        imported=custom;
        if(custom){
            int type=FPDF_GetFormType(d);
            check(FPDF_GetPageCount(d)>0,"PDF 没有可读页面");
            if(FPDF_GetSignatureCount(d)!=0||FPDF_GetSecurityHandlerRevision(d)!=-1)restriction="文档含签名或加密限制，仅允许查看";
            if(type!=0&&type!=1)restriction="XFA 表单只提供预览";
            documentRestriction=restriction;
            if(type==1){f=FPDFDOC_InitFormFillEnvironment(d,this);check(f,"表单初始化失败");}
            return;
        }
        check(FPDF_GetSignatureCount(d)==0&&FPDF_GetSecurityHandlerRevision(d)==-1,"签名、加密或状态未确认，拒绝写入");
        int type=FPDF_GetFormType(d);
        check(type==0||type==1,"不支持 XFA");
        check(FPDF_GetPageCount(d)>=1&&FPDF_GetPageCount(d)<=2,"仅支持单页或双页样张");
        if(type){check(FPDF_GetPageCount(d)==1,"原生控件限单页");f=FPDFDOC_InitFormFillEnvironment(d,this);check(f,"表单初始化失败");}
    }
    FPDF_PAGE page(int i){
        closePage();if(imported)restriction=documentRestriction;pageIndex=i;p=FPDF_LoadPage(d,i);check(p,"无法读取页面");
        FS_RECTF rect{};
        if(!FPDF_GetPageBoundingBox(p,&rect)||rect.left||rect.bottom||FPDFPage_GetRotation(p)){
            check(imported,"暂不支持非零原点或旋转");restriction="页面旋转或原点有偏移，当前仅提供预览";
        }
        if(f)FORM_OnAfterLoadPage(p,f);return p;
    }
    void closePage(){if(p){if(f)FORM_OnBeforeClosePage(p,f);FPDF_ClosePage(p);p=nullptr;}}
    Bytes save(){Writer w;check(FPDF_SaveAsCopy(d,&w,0),"保存失败");return std::move(w.out);}
    ~Document(){closePage();if(f)FPDFDOC_ExitFormFillEnvironment(f);if(d)FPDF_CloseDocument(d);}
};
#include "extract.inc"
#include "layout.inc"
#include "write.inc"
#include "handoff.inc"
#include "process.inc"
void boot(){loadDLL();FPDF_InitLibrary();}
void finish(){FPDF_DestroyLibrary();}
}
#ifndef PDFKIT_NO_MAIN
int main(){
    using namespace kit;
    _setmode(_fileno(stdin),_O_BINARY);_setmode(_fileno(stdout),_O_BINARY);
    try{
        string line;getline(cin,line);auto q=J::parse(line);
        Bytes input(istreambuf_iterator<char>(cin),{});
        check(input.size()&&input.size()<=50*1024*1024,"输入过大或为空");
        boot();
        auto result=process(q,input);
        finish();cout<<result.dump(-1,' ',false,J::error_handler_t::replace);
    }catch(const exception&e){cout<<J{{"error",e.what()}}.dump(-1,' ',false,J::error_handler_t::replace);}
}

#endif
