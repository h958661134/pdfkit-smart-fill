// Minimal read-only PDF object reader.
// PDFium's public API cannot hand out action dictionaries (FPDFAnnot_GetLinkedAnnot only wraps /Type /Annot
// dictionaries, measured in v0.4.0), so action classification needs a second, strictly static view of the same file.
// Scope: classic xref tables, xref streams, object streams, incremental updates, Flate with PNG predictors.
// Anything else (encryption, repaired files, other filters) fails with an exception and callers report "unknown".
// String contents are never stored, so scripts, URLs and field lists cannot be copied out of this reader.
namespace raw {
struct Obj;using P=shared_ptr<Obj>;
enum Type{tNull,tBool,tNum,tName,tStr,tArr,tDict,tRef,tStream};
struct Obj{
    Type t=tNull;double n=0;string s;vector<P> a;map<string,P> d;
    int num=0;                       // object number for references, also set on loaded indirect objects
    size_t pos=0,len=0;              // raw stream bytes inside the file (or inside |owner| for loaded streams)
};
struct Reject:runtime_error{using runtime_error::runtime_error;};
[[noreturn]] void fail(const char* why){throw Reject(why);}

// ---- Flate (RFC 1951) ----
struct Huff{short count[16];short symbol[288];};
struct Inflate{
    const unsigned char* in;size_t size,pos=0;unsigned bitbuf=0;int bitcnt=0;Bytes out;size_t limit;
    Inflate(const unsigned char* p,size_t n,size_t cap):in(p),size(n),limit(cap){}
    int bits(int need){
        long val=bitbuf;
        while(bitcnt<need){if(pos>=size)fail("压缩数据提前结束");val|=long(in[pos++])<<bitcnt;bitcnt+=8;}
        bitbuf=unsigned(val>>need);bitcnt-=need;return int(val&((1L<<need)-1));
    }
    static int build(Huff& h,const short* length,int n){
        for(int len=0;len<=15;len++)h.count[len]=0;
        for(int s=0;s<n;s++)h.count[length[s]]++;
        if(h.count[0]==n)return 0;
        int left=1;
        for(int len=1;len<=15;len++){left<<=1;left-=h.count[len];if(left<0)return left;}
        short offs[16];offs[1]=0;
        for(int len=1;len<15;len++)offs[len+1]=short(offs[len]+h.count[len]);
        for(int s=0;s<n;s++)if(length[s])h.symbol[offs[length[s]]++]=short(s);
        return left;
    }
    int decode(const Huff& h){
        int code=0,first=0,index=0;
        for(int len=1;len<=15;len++){
            code|=bits(1);int count=h.count[len];
            if(code-count<first)return h.symbol[index+(code-first)];
            index+=count;first+=count;first<<=1;code<<=1;
        }
        fail("压缩编码无效");
    }
    void codes(const Huff& lit,const Huff& dist){
        static const short lens[29]={3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258};
        static const short lext[29]={0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0};
        static const short dists[30]={1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577};
        static const short dext[30]={0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13};
        for(;;){
            int sym=decode(lit);
            if(sym<256){if(out.size()>=limit)fail("解压结果过大");out.push_back((unsigned char)sym);}
            else if(sym==256)return;
            else{
                sym-=257;if(sym>=29)fail("压缩长度无效");
                int len=lens[sym]+bits(lext[sym]);
                int ds=decode(dist);if(ds>=30)fail("压缩距离无效");
                size_t d=size_t(dists[ds]+bits(dext[ds]));
                if(d>out.size()||out.size()+len>limit)fail("压缩引用无效");
                for(int i=0;i<len;i++)out.push_back(out[out.size()-d]);
            }
        }
    }
    Bytes run(){
        int last;
        do{
            last=bits(1);int type=bits(2);
            if(type==0){
                bitbuf=0;bitcnt=0;
                if(pos+4>size)fail("存储块无效");
                unsigned len=in[pos]|(in[pos+1]<<8),inv=in[pos+2]|(in[pos+3]<<8);pos+=4;
                if(len!=(~inv&0xffff)||pos+len>size||out.size()+len>limit)fail("存储块长度无效");
                out.insert(out.end(),in+pos,in+pos+len);pos+=len;
            }else if(type==1){
                static Huff lit,dist;static bool ready=false;
                if(!ready){
                    short l[288];int s=0;for(;s<144;s++)l[s]=8;for(;s<256;s++)l[s]=9;for(;s<280;s++)l[s]=7;for(;s<288;s++)l[s]=8;
                    build(lit,l,288);for(s=0;s<30;s++)l[s]=5;build(dist,l,30);ready=true;
                }
                codes(lit,dist);
            }else if(type==2){
                static const short order[19]={16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15};
                int nlen=bits(5)+257,ndist=bits(5)+1,ncode=bits(4)+4;
                if(nlen>286||ndist>30)fail("动态编码表无效");
                short lengths[320]={0};
                for(int i=0;i<ncode;i++)lengths[order[i]]=short(bits(3));
                for(int i=ncode;i<19;i++)lengths[order[i]]=0;
                Huff lencode;if(build(lencode,lengths,19)!=0)fail("编码长度表无效");
                int idx=0;short ll[320]={0};
                while(idx<nlen+ndist){
                    int sym=decode(lencode);
                    if(sym<16)ll[idx++]=short(sym);
                    else{
                        int len=0,rep;
                        if(sym==16){if(!idx)fail("重复无前值");len=ll[idx-1];rep=3+bits(2);}
                        else if(sym==17)rep=3+bits(3);else rep=11+bits(7);
                        if(idx+rep>nlen+ndist)fail("重复超出范围");
                        while(rep--)ll[idx++]=short(len);
                    }
                }
                if(ll[256]==0)fail("缺少结束码");
                Huff lit,dist;
                if(build(lit,ll,nlen)<0)fail("字面码表无效");
                if(build(dist,ll+nlen,ndist)<0)fail("距离码表无效");
                codes(lit,dist);
            }else fail("压缩块类型无效");
        }while(!last);
        return std::move(out);
    }
};
Bytes zlibInflate(const unsigned char* p,size_t n,size_t cap){
    if(n<3||(p[0]&15)!=8||((p[0]<<8)|p[1])%31)fail("不是 zlib 数据");
    return Inflate(p+2,n-2,cap).run();
}

// ---- parser ----
struct Doc;
struct Parser{
    const Bytes& b;size_t p;Doc* doc;
    Parser(const Bytes& x,size_t at,Doc* d=nullptr):b(x),p(at),doc(d){}
    static bool ws(int c){return c==0||c==9||c==10||c==12||c==13||c==32;}
    static bool delim(int c){return c=='('||c==')'||c=='<'||c=='>'||c=='['||c==']'||c=='{'||c=='}'||c=='/'||c=='%';}
    int peek()const{return p<b.size()?b[p]:-1;}
    void skip(){
        while(p<b.size()){
            int c=b[p];
            if(ws(c))p++;
            else if(c=='%'){while(p<b.size()&&b[p]!=10&&b[p]!=13)p++;}
            else break;
        }
    }
    bool keyword(const char* k){
        skip();size_t n=strlen(k);
        if(p+n>b.size()||memcmp(&b[p],k,n))return false;
        if(p+n<b.size()&&!ws(b[p+n])&&!delim(b[p+n]))return false;
        p+=n;return true;
    }
    long long integer(){
        skip();size_t start=p;long long v=0;
        while(p<b.size()&&b[p]>='0'&&b[p]<='9'){v=v*10+(b[p]-'0');p++;if(v>(1LL<<40))fail("整数过大");}
        if(p==start)fail("需要整数");return v;
    }
    P parse(int depth);
    P number();
    void streamBody(P& o);
};
P Parser::number(){
    size_t start=p;bool real=false;
    if(p<b.size()&&(b[p]=='+'||b[p]=='-'))p++;
    while(p<b.size()&&((b[p]>='0'&&b[p]<='9')||b[p]=='.')){if(b[p]=='.')real=true;p++;}
    if(p==start)fail("无法识别的内容");
    auto o=make_shared<Obj>();o->t=tNum;
    string text(reinterpret_cast<const char*>(&b[start]),p-start);
    char* end=nullptr;o->n=strtod(text.c_str(),&end);
    if(!real&&text[0]!='-'&&text[0]!='+'){
        // "n g R" lookahead
        size_t save=p;skip();
        if(p<b.size()&&b[p]>='0'&&b[p]<='9'){
            while(p<b.size()&&b[p]>='0'&&b[p]<='9')p++;
            skip();
            if(p<b.size()&&b[p]=='R'&&(p+1>=b.size()||ws(b[p+1])||delim(b[p+1]))){
                p++;o->t=tRef;o->num=int(o->n);if(o->n<0||o->n>1e8)fail("引用编号无效");return o;
            }
        }
        p=save;
    }
    return o;
}
P Parser::parse(int depth){
    if(depth>40)fail("对象嵌套过深");
    skip();int c=peek();if(c<0)fail("对象提前结束");
    auto o=make_shared<Obj>();
    if(c=='/'){
        p++;o->t=tName;
        while(p<b.size()&&!ws(b[p])&&!delim(b[p])){
            if(b[p]=='#'&&p+2<b.size()&&isxdigit(b[p+1])&&isxdigit(b[p+2])){o->s+=char(stoi(string(reinterpret_cast<const char*>(&b[p+1]),2),nullptr,16));p+=3;}
            else o->s+=char(b[p++]);
            if(o->s.size()>256)fail("名称过长");
        }
        return o;
    }
    if(c=='('){
        p++;o->t=tStr;int level=1;
        while(p<b.size()&&level){
            int ch=b[p++];
            if(ch=='\\'){if(p<b.size())p++;}
            else if(ch=='(')level++;else if(ch==')')level--;
        }
        if(level)fail("字符串未结束");return o;
    }
    if(c=='<'){
        if(p+1<b.size()&&b[p+1]=='<'){
            p+=2;o->t=tDict;
            for(;;){
                skip();if(p+1<b.size()&&b[p]=='>'&&b[p+1]=='>'){p+=2;break;}
                if(peek()!='/')fail("字典键无效");
                auto key=parse(depth+1);
                o->d[key->s]=parse(depth+1);
                if(o->d.size()>20000)fail("字典过大");
            }
            return o;
        }
        p++;o->t=tStr;while(p<b.size()&&b[p]!='>')p++;if(p>=b.size())fail("十六进制字符串未结束");p++;return o;
    }
    if(c=='['){
        p++;o->t=tArr;
        for(;;){
            skip();if(peek()==']'){p++;break;}
            if(peek()<0)fail("数组未结束");
            o->a.push_back(parse(depth+1));
            if(o->a.size()>200000)fail("数组过大");
        }
        return o;
    }
    if(c=='t'&&keyword("true")){o->t=tBool;o->n=1;return o;}
    if(c=='f'&&keyword("false")){o->t=tBool;return o;}
    if(c=='n'&&keyword("null"))return o;
    if(c=='+'||c=='-'||c=='.'||(c>='0'&&c<='9'))return number();
    fail("无法识别的内容");
}

// ---- document ----
struct Entry{int type=0;size_t a=0;int b=0;};
struct Doc{
    const Bytes& b;size_t base=0;
    map<int,Entry> xref;P trailer;bool encrypted=false;
    map<int,P> cache;map<int,shared_ptr<Bytes>> objstmData;map<int,vector<pair<int,size_t>>> objstmIndex;
    int loads=0;
    explicit Doc(const Bytes& bytes):b(bytes){load();}
    P res(P x,int hops=0){
        while(x&&x->t==tRef){if(++hops>8)fail("引用链过长");x=get(x->num);}
        return x;
    }
    P at(const P& dict,const char* key){
        if(!dict||dict->t!=tDict&&dict->t!=tStream)return nullptr;
        auto it=dict->d.find(key);return it==dict->d.end()?nullptr:res(it->second);
    }
    Bytes streamData(Obj& s,const Bytes& owner){
        if(s.t!=tStream)fail("不是流");
        const unsigned char* src=owner.data()+s.pos;size_t n=s.len;
        auto filter=s.d.count("Filter")?res(s.d["Filter"]):nullptr;
        string name;
        if(filter&&filter->t==tName)name=filter->s;
        else if(filter&&filter->t==tArr&&filter->a.size()==1){auto f=res(filter->a[0]);if(f&&f->t==tName)name=f->s;else fail("过滤器无效");}
        else if(filter)fail("过滤器无效");
        if(name.empty())return Bytes(src,src+n);
        if(name!="FlateDecode"&&name!="Fl")fail("暂不支持该过滤器");
        auto out=zlibInflate(src,n,64u<<20);
        P parms=s.d.count("DecodeParms")?res(s.d["DecodeParms"]):nullptr;
        if(parms&&parms->t==tArr&&parms->a.size()==1)parms=res(parms->a[0]);
        int predictor=1,columns=1,colors=1,bpc=8;
        if(parms&&parms->t==tDict){
            auto g=[&](const char* k,int d){auto v=at(parms,k);return v&&v->t==tNum?int(v->n):d;};
            predictor=g("Predictor",1);columns=g("Columns",1);colors=g("Colors",1);bpc=g("BitsPerComponent",8);
        }
        if(predictor==1)return out;
        if(predictor<10||columns<1||columns>65536||colors<1||colors>8||bpc!=8)fail("暂不支持该预测器");
        size_t bpp=size_t(colors),row=size_t(columns)*bpp;
        if(out.size()%(row+1))fail("预测数据长度无效");
        size_t rows=out.size()/(row+1);Bytes outp(rows*row);
        for(size_t y=0;y<rows;y++){
            int f=out[y*(row+1)];
            for(size_t x=0;x<row;x++){
                int v=out[y*(row+1)+1+x];
                int a=x>=bpp?outp[y*row+x-bpp]:0,u=y?outp[(y-1)*row+x]:0,c=(x>=bpp&&y)?outp[(y-1)*row+x-bpp]:0;
                int add;
                switch(f){
                case 0:add=0;break;case 1:add=a;break;case 2:add=u;break;case 3:add=(a+u)>>1;break;
                case 4:{int q=a+u-c,pa=abs(q-a),pb=abs(q-u),pc=abs(q-c);add=(pa<=pb&&pa<=pc)?a:(pb<=pc?u:c);break;}
                default:fail("预测滤波无效");
                }
                outp[y*row+x]=(unsigned char)(v+add);
            }
        }
        return outp;
    }
    void streamLength(Parser& ps,P& o){
        ps.skip();
        if(!ps.keyword("stream"))return;
        if(ps.p<b.size()&&b[ps.p]=='\r')ps.p++;
        if(ps.p<b.size()&&b[ps.p]=='\n')ps.p++;
        o->t=tStream;o->pos=ps.p;
        long long len=-1;
        auto it=o->d.find("Length");
        if(it!=o->d.end()){
            P v=it->second;
            if(v->t==tRef&&v->num!=o->num)v=res(v);
            if(v&&v->t==tNum&&v->n>=0)len=(long long)v->n;
        }
        auto valid=[&](long long n){
            if(n<0||o->pos+size_t(n)>b.size())return false;
            Parser q(b,o->pos+size_t(n));return q.keyword("endstream");
        };
        if(!valid(len)){
            static const char tag[]="endstream";
            auto at=std::search(b.begin()+o->pos,b.end(),tag,tag+9);
            if(at==b.end())fail("流没有结束标记");
            size_t e=size_t(at-b.begin());
            if(e>o->pos&&b[e-1]=='\n')e--;if(e>o->pos&&b[e-1]=='\r')e--;
            len=(long long)(e-o->pos);
        }
        o->len=size_t(len);
    }
    P get(int num){
        auto c=cache.find(num);if(c!=cache.end())return c->second;
        if(++loads>60000)fail("读取对象过多");
        auto e=xref.find(num);P o;
        if(e==xref.end()||e->second.type==0){o=make_shared<Obj>();}
        else if(e->second.type==1){
            Parser ps(b,base+e->second.a,this);
            if(ps.integer()!=num)fail("对象编号与交叉引用不符");ps.integer();
            if(!ps.keyword("obj"))fail("缺少 obj");
            o=ps.parse(0);o->num=num;
            if(o->t==tDict)streamLength(ps,o);
        }else{
            int sn=int(e->second.a);
            auto data=objstmData.find(sn);
            if(data==objstmData.end()){
                auto owner=get(sn);
                if(!owner||owner->t!=tStream||sn==num)fail("对象流无效");
                auto at_=xref.find(sn);if(at_==xref.end()||at_->second.type!=1)fail("对象流必须是顶层对象");
                auto N=at(owner,"N"),First=at(owner,"First");
                if(!N||!First||N->t!=tNum||First->t!=tNum||N->n<0||N->n>200000)fail("对象流头无效");
                auto decoded=make_shared<Bytes>(streamData(*owner,b));
                Parser hp(*decoded,0);vector<pair<int,size_t>> idx;
                for(int i=0;i<int(N->n);i++){int n=int(hp.integer());size_t off=size_t(hp.integer());idx.push_back({n,size_t(First->n)+off});}
                data=objstmData.emplace(sn,decoded).first;objstmIndex[sn]=idx;
            }
            auto& idx=objstmIndex[sn];int i=e->second.b;
            if(i<0||i>=int(idx.size())||idx[size_t(i)].first!=num)fail("对象流索引不符");
            Parser ps(*data->second,idx[size_t(i)].second,this);
            o=ps.parse(0);o->num=num;
        }
        cache[num]=o;return o;
    }
    void put(int num,Entry e){if(!xref.count(num)){if(xref.size()>4000000)fail("交叉引用过大");xref[num]=e;}}
    P section(size_t off,vector<size_t>& next){
        if(off>=b.size())fail("startxref 越界");
        Parser ps(b,off,this);P dict;
        if(ps.keyword("xref")){
            for(;;){
                if(ps.keyword("trailer"))break;
                long long start=ps.integer(),count=ps.integer();
                if(count<0||size_t(count)>b.size()/10)fail("交叉引用条目数无效");
                for(long long i=0;i<count;i++){
                    long long o=ps.integer();ps.integer();ps.skip();
                    int t=ps.peek();
                    if(t!='n'&&t!='f')fail("交叉引用条目无效");
                    ps.p++;put(int(start+i),{t=='n'?1:0,size_t(o),0});
                }
            }
            dict=ps.parse(0);
        }else{
            ps.integer();ps.integer();
            if(!ps.keyword("obj"))fail("找不到交叉引用");
            dict=ps.parse(0);
            if(!dict||dict->t!=tDict)fail("交叉引用流无效");
            streamLength(ps,dict);
            if(dict->t!=tStream||!dict->d.count("W"))fail("交叉引用流无效");
            auto data=streamData(*dict,b);
            auto W=res(dict->d["W"]);
            if(!W||W->t!=tArr||W->a.size()!=3)fail("交叉引用宽度无效");
            int w[3];for(int i=0;i<3;i++){if(W->a[size_t(i)]->t!=tNum)fail("交叉引用宽度无效");w[i]=int(W->a[size_t(i)]->n);if(w[i]<0||w[i]>8)fail("交叉引用宽度无效");}
            size_t rowLen=size_t(w[0]+w[1]+w[2]);if(!rowLen)fail("交叉引用宽度无效");
            vector<long long> index;
            auto I=dict->d.count("Index")?res(dict->d["Index"]):nullptr;
            if(I&&I->t==tArr){for(auto& v:I->a){if(v->t!=tNum)fail("索引无效");index.push_back((long long)v->n);}}
            else{auto S=at(dict,"Size");if(!S||S->t!=tNum)fail("缺少 Size");index={0,(long long)S->n};}
            if(index.size()%2)fail("索引无效");
            size_t at_=0;
            auto field=[&](int width,long long def){
                if(!width)return def;
                unsigned long long v=0;for(int i=0;i<width;i++)v=(v<<8)|data[at_++];return (long long)v;
            };
            for(size_t k=0;k<index.size();k+=2)for(long long i=0;i<index[k+1];i++){
                if(at_+rowLen>data.size())fail("交叉引用数据不足");
                long long t=field(w[0],1),a=field(w[1],0),c=field(w[2],0);
                put(int(index[k]+i),{t==1?1:t==2?2:0,size_t(a),int(c)});
            }
        }
        if(!dict)fail("缺少 trailer");
        auto prev=dict->d.find("Prev");
        if(prev!=dict->d.end()&&prev->second->t==tNum)next.push_back(size_t(prev->second->n));
        auto hy=dict->d.find("XRefStm");
        if(hy!=dict->d.end()&&hy->second->t==tNum)next.push_back(size_t(hy->second->n));
        return dict;
    }
    void load(){
        if(b.size()<16)fail("文件过小");
        size_t head=0,lim=min<size_t>(b.size()-5,1024);
        static const char sig[]="%PDF-";
        auto f=std::search(b.begin(),b.begin()+lim+5,sig,sig+5);
        if(f==b.begin()+lim+5)fail("缺少 PDF 头");
        base=size_t(f-b.begin());(void)head;
        static const char tag[]="startxref";
        size_t from=b.size()>2048?b.size()-2048:0;
        auto it=std::find_end(b.begin()+from,b.end(),tag,tag+9);
        if(it==b.end())fail("缺少 startxref");
        Parser ps(b,size_t(it-b.begin())+9);
        size_t first=size_t(ps.integer());
        vector<size_t> todo{base+first};set<size_t> seen;
        while(!todo.empty()){
            size_t off=todo.back();todo.pop_back();
            if(!seen.insert(off).second)continue;
            if(seen.size()>64)fail("交叉引用节过多");
            vector<size_t> next;auto dict=section(off,next);
            if(!trailer)trailer=dict;
            for(auto n:next)todo.push_back(base+n);
        }
        auto enc=trailer->d.find("Encrypt");
        encrypted=enc!=trailer->d.end();
        if(!trailer->d.count("Root"))fail("缺少 Root");
    }
    // Pages in the order PDFium numbers them: depth-first over /Kids.
    P walk(const P& node,int target,int& counter,int depth,set<Obj*>& seen){
        if(!node||(node->t!=tDict)||depth>64||!seen.insert(node.get()).second)return nullptr;
        auto kids=at(node,"Kids");
        if(!kids||kids->t!=tArr){return counter++==target?node:nullptr;}
        for(auto& k:kids->a){auto r=walk(res(k),target,counter,depth+1,seen);if(r)return r;}
        return nullptr;
    }
    P page(int index){
        auto root=res(trailer->d["Root"]);auto pages=at(root,"Pages");
        int counter=0;set<Obj*> seen;return walk(pages,index,counter,0,seen);
    }
    // Annotation dictionaries as PDFium lists them: non-dictionaries and Popup annotations are skipped.
    vector<P> annots(const P& page){
        vector<P> out;auto a=at(page,"Annots");
        if(!a||a->t!=tArr)return out;
        for(auto& e:a->a){
            auto d=res(e);if(!d||d->t!=tDict)continue;
            auto st=at(d,"Subtype");if(st&&st->t==tName&&st->s=="Popup")continue;
            out.push_back(d);
        }
        return out;
    }
};
} // namespace raw
