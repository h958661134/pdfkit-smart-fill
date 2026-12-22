// Restricted to the bundled, hash-checked Noto Sans SC TTF (long loca).
// Keep original glyph IDs for composites. Replace cmap so an unused
// compatibility ideograph cannot shadow a requested character in PDFium.
namespace ttf {
uint16_t word(const Bytes& b,size_t pos){return b.at(pos)*256u+b.at(pos+1);}
uint32_t num(const Bytes& b,size_t pos){return (uint32_t(word(b,pos))<<16)+word(b,pos+2);}
void u16(Bytes& b,uint16_t v){b.push_back(v>>8);b.push_back(v&255);}
void u32(Bytes& b,uint32_t v){u16(b,v>>16);u16(b,v);}
void patch(Bytes& b,size_t pos,uint32_t v){for(int i=3;i>=0;i--){b.at(pos+i)=v&255;v>>=8;}}
void pad(Bytes& b){while(b.size()%4)b.push_back(0);}
uint32_t checksum(const Bytes& b){uint32_t s=0;for(size_t i=0;i<b.size();i+=4)s+=num(b,i);return s;}
Bytes subset(const wstring& chars){
    ifstream f("vendor/NotoSansSC[wght].ttf",ios::binary|ios::ate);
    check(f&&f.tellg()==17772300,"中文字库不匹配");
    Bytes src(17772300);f.seekg(0);check(bool(f.read((char*)src.data(),src.size())),"读取字体失败");
    map<string,size_t> off;
    map<string,Bytes> tabs;
    set<string> keep={"head","hhea","hmtx","maxp","name","OS/2","post","gasp","prep"};
    for(size_t i=12;i<12+16*word(src,4);i+=16){
        string key((const char*)&src.at(i),4);
        size_t start=num(src,i+8),end=start+num(src,i+12);
        check(end<=src.size(),"字体表越界");
        off[key]=start;
        if(keep.count(key))tabs[key]=Bytes(src.begin()+start,src.begin()+end);
    }
    auto loc=off.at("loca"),gly=off.at("glyf"),cm=off.at("cmap");
    check(word(tabs.at("head"),50)==1,"需要长索引");
    size_t sub=0;
    for(size_t i=cm+4;i<cm+4+8*word(src,cm+2);i+=8)
        if(word(src,i)==3&&word(src,i+2)==10)sub=cm+num(src,i+4);
    check(sub&&word(src,sub)==12,"Unicode 字体映射缺失");
    set<uint16_t> codes(chars.begin(),chars.end()),gids;codes.insert(32);
    size_t n=word(tabs.at("maxp"),4);vector<uint16_t> stack={0};
    auto& c=tabs["cmap"];u16(c,0);u16(c,1);u16(c,3);u16(c,1);u32(c,12);
    int seg=int(codes.size())+1,k=0;while((2<<k)<=seg)++k;
    check(seg<8000,"单次字库过大");u16(c,4);u16(c,16+8*seg);u16(c,0);
    u16(c,2*seg);u16(c,2<<k);u16(c,k);u16(c,2*seg-(2<<k));
    for(int i=0;i<2;i++){for(auto cp:codes)u16(c,cp);u16(c,65535);if(!i)u16(c,0);}
    for(auto cp:codes){
        unsigned id=0;
        for(size_t j=sub+16;j<sub+16+12*num(src,sub+12);j+=12){
            if(num(src,j)<=cp&&cp<=num(src,j+4)){id=num(src,j+8)+cp-num(src,j);break;}
        }
        check(id&&id<n&&cp!=65535,"字库缺少所填字符，请更换内容");
        check(gids.insert(id).second,"同一字形对应多种编码，需要确认");
        u16(c,id-cp);stack.push_back(id);
    }
    u16(c,1);for(int i=0;i<seg;i++)u16(c,0);
    set<uint16_t> used;
    while(!stack.empty()){
        auto id=stack.back();stack.pop_back();if(!used.insert(id).second)continue;
        check(id<n,"组合字形越界");
        size_t start=gly+num(src,loc+4*id),end=gly+num(src,loc+4*id+4);
        if(start==end||word(src,start)!=65535)continue;
        for(size_t j=start+10;j+4<=end;){
            auto flags=word(src,j);stack.push_back(word(src,j+2));
            j+=4+(flags&1?4:2)+(flags&8?2:flags&64?4:flags&128?8:0);
            if(!(flags&32))break;
        }
    }
    auto& g=tabs["glyf"];auto& l=tabs["loca"];
    for(size_t id=0;id<n;id++){
        u32(l,g.size());if(!used.count(id))continue;
        size_t start=gly+num(src,loc+4*id),end=gly+num(src,loc+4*id+4);
        check(start<=end&&end<=src.size(),"字形边界错误");
        g.insert(g.end(),src.begin()+start,src.begin()+end);pad(g);
    }
    u32(l,g.size());patch(tabs.at("head"),8,0);
    Bytes out;int power=0;while((2u<<power)<=tabs.size())++power;
    u32(out,65536);u16(out,tabs.size());u16(out,16<<power);u16(out,power);u16(out,16*tabs.size()-(16<<power));
    size_t offset=12+16*tabs.size(),head=0;
    for(auto& [key,t]:tabs){
        if(key=="head")head=offset;
        auto length=t.size();pad(t);out.insert(out.end(),key.begin(),key.end());
        u32(out,checksum(t));u32(out,offset);u32(out,length);offset+=t.size();
    }
    for(auto& [key,t]:tabs)out.insert(out.end(),t.begin(),t.end());
    patch(out,head+8,0xB1B0AFBAu-checksum(out));return out;
}
}
using ttf::subset;

