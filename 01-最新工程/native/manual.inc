// P049: a manual frame is judged twice and the two answers are reported apart.
// Object check: what PDF objects (controls, locks, annotations, text, other frames) sit under the frame.
// Pixel check: what the rendered pixels look like. A full-page scan image is only a base: its blank paper stays writable.
J scanBase(const Page& p){
    double area=p.width*p.height;J out={{"present",false},{"rect",nullptr},{"count",0}};
    for(auto& s:p.raw.at("shapes")){
        if(s["kind"]!="图像")continue;auto b=box(s["rect"]);
        if((b.r-b.l)*(b.t-b.b)>=area*.8){out["present"]=true;out["rect"]=s["rect"];out["count"]=out["count"].get<int>()+1;}
    }
    return out;
}
J objectProbe(const Page& p,Box b){
    J out={{"ok",true},{"kind","none"},{"detail","框内没有控件、保护区、批注、正文文字或其他补填框"}};
    auto fail=[&](const char* kind,const string& d){out={{"ok",false},{"kind",kind},{"detail",d}};};
    for(auto& other:p.fields)if(other["method"]=="manual"&&b.hits(box(other["rect"]))){fail("frame","与已有补填框重叠");return out;}
    for(auto& w:p.raw.at("widgets"))if(b.hits(box(w["rect"]))){fail("widget","压到原生控件"+string(w.contains("name")?"「"+w["name"].get<string>()+"」":""));return out;}
    for(auto& l:p.locks)if(b.hits(box(l["rect"]))){
        fail("lock",l.value("source",string("layout"))+"限制 · "+l.value("rule",l.value("label",string())));return out;
    }
    for(auto& a:p.raw.at("annotations"))if(b.hits(box(a["rect"]))){fail("annotation","压到批注 #"+to_string(a.value("index",0)));return out;}
    for(auto& g:p.glyphs)if(b.has(g.rect.x(),g.rect.y(),.2)){fail("text","压到正文文字「"+g.text+"」");return out;}
    return out;
}
J pixelProbe(const Page& p,const Raster& img,Box b){
    J base=scanBase(p);
    J out={{"ok",true},{"status","uniform"},{"detail","框内像素一致，视为空白"},{"scanBase",base["present"]}};
    {
        // a uniform area only counts as blank when it is light; a solid dark block (stamp, black bar) is content
        int cx=int(b.x()*2),cy=img.h-int(b.y()*2);
        if(cx>=0&&cx<img.w&&cy>=0&&cy<img.h&&blank(img,b)){
            auto c=&img.rgb[3*(cy*img.w+cx)];
            if(min({c[0],c[1],c[2]})>=(base["present"].get<bool>()?225:160))return out;
        }
    }
    int l=int(ceil(b.l*2))+1,r=int(floor(b.r*2))-1,top=img.h-int(floor(b.t*2))+1,bot=img.h-int(ceil(b.b*2))-1;
    if(l<0||r>img.w||top<0||bot>img.h||r<=l||bot<=top){out={{"ok",false},{"status","outside"},{"detail","框超出页面渲染范围"},{"scanBase",base["present"]}};return out;}
    long total=0,dark=0,mid=0,nonWhite=0;
    const unsigned char* first=&img.rgb[3*(top*img.w+l)];bool same=true;
    for(int y=top;y<bot;y++)for(int x=l;x<r;x++){
        auto a=&img.rgb[3*(y*img.w+x)];total++;
        if(memcmp(a,first,3))same=false;
        int m=min({a[0],a[1],a[2]});
        if(m<110)dark++;else if(m<225)mid++;
        if(m<225)nonWhite++;
    }
    out["stats"]={{"pixels",total},{"dark",dark},{"midGray",mid},{"nonWhite",nonWhite}};
    if(same&&min({first[0],first[1],first[2]})>=(base["present"].get<bool>()?225:160))return out;
    if(nonWhite==0){out["status"]="white";out["detail"]=base["present"]?"整页扫描底图在此处为白纸，可补填":"框内为近白色，可补填";return out;}
    out["ok"]=false;
    if(dark*200>=total||dark>=12){out["status"]="content";
        out["detail"]=base["present"]?"扫描底图上此处有深色内容（印章、文字或污点）":"此处有文字、图案或边线";}
    else {out["status"]="unclear";out["detail"]="此处灰度不均，看不清是否为空白，请人工核验后重新框选";}
    return out;
}
void manual(Page& p,const Raster& img,const J& list){
    check(list.is_array()&&list.size()<=150,"每页最多补填 150 处");
    set<string> ids;
    for(auto& v:list){
        auto& coords=v.at("rect");check(coords.is_array()&&coords.size()==4,"选择框无效");
        auto b=box(coords);string id=v.at("id");
        check(id.find("m"+to_string(p.index)+"_")==0&&id.size()<50&&ids.insert(id).second,"补填标识无效");
        check(valid(p,b)&&b.r-b.l>=12&&b.t-b.b>=10,"补填范围太小或超过页面");
        auto obj=objectProbe(p,b);
        string kind=obj["kind"];
        string tail="（对象检查："+obj.value("detail",string())+"；";
        if(!obj["ok"]){
            string head=kind=="frame"?"补填框之间不能重叠：同一位置有多份内容，请取消重复输入":kind=="widget"?"不能覆盖控件，请在蓝框输入":
                kind=="lock"?"不能在保护区域补填":kind=="annotation"?"补填位置有批注，请重新框选空白":"补填位置有文字、图案或边线，请重新框选空白";
            check(false,head+tail+"像素检查：未执行）");
        }
        auto ctx=context(p,b);
        check(!reserved(ctx.label)&&!reserved(ctx.role),"不能在审批、合计或签署区域补填"+tail+"来源：标签/区块含禁填词）");
        auto pix=pixelProbe(p,img,b);
        check(pix["ok"].get<bool>(),string(pix["status"]=="unclear"?"补填位置图像看不清，请人工核验后重新框选空白":"补填位置有文字、图案或边线，请重新框选空白")+tail+"像素检查："+pix["detail"].get<string>()+"）");
        p.add(b,"手动补填","",id);p.fields.back()["method"]="manual";
        p.fields.back()["probe"]={{"object",obj},{"pixel",pix}};
    }
}
