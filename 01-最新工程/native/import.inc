// File imports never use a sample ID, preset coordinates or an expected-answer table.
#include "fold.inc"
namespace userpdf {
string compact(string s){
    string out;
    for(wchar_t c:foldWide(wide(s))){
        if(c==L' '||c==L':'||c==L'：'||c==0x3000||c==L'*'||c==L'_'||c==L'-'||c==L'　')continue;
        if(c>='A'&&c<='Z')c+=32;
        out+=utf8(wstring(1,c));
    }
    return out;
}
#include "limits.inc"
string keyOf(string label,string role=""){
    string v=compact(label);
    static const Dict aliases={{"name","person.name"},{"fullname","person.name"},{"applicantname","person.name"},{"yourname","person.name"},
        {"姓名","person.name"},{"全名","person.name"},{"申请人姓名","person.name"},{"名字","person.name"},{"年龄","person.age"},{"age","person.age"},
        {"电话","person.phone"},{"手机","person.phone"},{"手机号","person.phone"},{"联系电话","person.phone"},{"电话号码","person.phone"},
        {"mobile","person.phone"},{"tel","person.phone"},{"phone","person.phone"},{"phonenumber","person.phone"},{"mobilephone","person.phone"},
        {"email","person.email"},{"emailaddress","person.email"},{"邮箱","person.email"},{"电子邮件","person.email"},{"邮件地址","person.email"},
        {"公司","person.org"},{"单位","person.org"},{"公司名称","person.org"},{"单位名称","person.org"},{"company","person.org"},{"organization","person.org"},
        {"address","person.address"},{"住址","person.address"},{"地址","person.address"},{"家庭住址","person.address"},{"联系地址","person.address"},
        {"邮编","person.postal"},{"zipcode","person.postal"},{"postalcode","person.postal"},{"职位","person.role"},{"jobtitle","person.role"},
        {"出生年月日","person.birthday"},{"birthdate","person.birthday"},{"dateofbirth","person.birthday"},{"dob","person.birthday"},
        {"emergencycontact","other.name"},{"紧急联系人姓名","other.name"},{"紧急联系人电话","other.phone"},{"emergencyphone","other.phone"},
        {"日期","system.date"},{"填表日期","system.date"},{"填写日期","system.date"},{"date","system.date"},
        {"item","records[].item"},{"qty","records[].qty"},{"quantity","records[].qty"},{"unitprice","records[].price"},{"amount","records[].amount"}};
    string key;
    if(aliases.count(v))key=aliases.at(v);
    else if(labels.count(v))key=labels.at(v);
    else if(attrs.count(v))key="person."+attrs.at(v);
    else if(expense.count(v))key="records[]."+expense.at(v);
    if((role=="紧急联系人"||role=="共同申请人"||role=="收件人信息")&&key.find("person.")==0)key="other."+key.substr(7);
    if(role=="人员信息")key="";
    return key;
}
bool valid(const Page& p,Box b){
    return b.l>=0&&b.b>=0&&b.t<=p.height+.01&&b.r<=p.width+.01&&b.r-b.l>=10&&b.t-b.b>=8;
}
bool occupied(const Page& p,Box b){
    for(auto& g:p.glyphs)if(b.has(g.rect.x(),g.rect.y(),.2))return true;
    for(auto& a:p.raw.at("annotations"))if(b.hits(box(a["rect"])))return true;
    return false;
}
bool scanWhite(const Raster& im,Box b){
    int L=ceil(b.l*2)+1,R=floor(b.r*2)-1,T=im.h-floor(b.t*2)+1,B=im.h-ceil(b.b*2)-1;
    if(L<0||T<0||B>im.h||R>im.w||R<=L||B<=T)return false;
    for(int y=T;y<B;y++)for(int x=L;x<R;x++){
        auto a=&im.rgb[3*(y*im.w+x)];
        if(min({a[0],a[1],a[2]})<225)return false;
    }
    return true;
}
struct Nearby {string label,role;Box evidence;J roleEvidence=J::object();};
bool undefinedRole(const string& t){return t=="委托人"||t=="代理人"||t=="委托代理人"||t=="法定代表人"||t=="监护人";}
bool isHeading(const string& t){return roles.count(t)||t=="审批人"||t=="申请人"||t=="人员信息";}
// Role heading above a field. Headings that share a row split the page into zones: a field only reads the heading of
// its own zone. A lone heading keeps the old rule, and the evidence says which rule decided.
Nearby context(Page& p,Box b){
    Nearby z;double left=-1e9,above=1e9,top0=1e9;string prior,undef;Box last,undefAt;
    struct H{string text;Box r;bool u;};vector<H> heads;
    for(auto& t:p.runs){
        auto a=t.rect;
        if(a.r<=b.l+1&&a.r>left&&b.l-a.r<135&&a.y()>=b.b-2&&a.y()<=b.t+2){
            z.label=t.text;z.evidence=a;left=a.r;
        }
        if(a.x()>=b.l-2&&a.x()<=b.r+2&&a.b>=b.t-1&&a.b-b.t<80&&a.b<above){prior=t.text;last=a;above=a.b;}
        if(isHeading(t.text))heads.push_back({t.text,a,false});
        else if(undefinedRole(t.text))heads.push_back({t.text,a,true});
        if(undefinedRole(t.text)&&a.b>b.t-1&&a.l<b.r&&a.b-b.t<260&&(a.b<top0||top0>1e8)){top0=a.b;undef=t.text;undefAt=a;}
    }
    if(z.label.empty()||digits(z.label)){z.label=prior;z.evidence=last;}
    J candidates=J::array();double top=1e9;int chosen=-1;bool blocked=false;string rule="none";double zl=-1e9,zr=1e9;
    for(size_t i=0;i<heads.size();i++){
        auto& h=heads[i];
        if(!(h.r.b>b.t-1&&h.r.l<b.r))continue;
        vector<size_t> row;
        for(size_t k=0;k<heads.size();k++)if(abs(heads[k].r.y()-h.r.y())<4)row.push_back(k);
        sort(row.begin(),row.end(),[&](size_t x,size_t y){return heads[x].r.l<heads[y].r.l;});
        double lo=-1e9,hi=1e9;bool inZone=true,alignedLabel=false;
        if(row.size()>1){
            size_t at=find(row.begin(),row.end(),i)-row.begin();
            if(at>0)lo=(heads[row[at-1]].r.l+h.r.l)/2;
            if(at+1<row.size())hi=(h.r.l+heads[row[at+1]].r.l)/2;
            inZone=b.x()>=lo&&b.x()<hi&&b.l>=lo;
            // A long empty box can cross the midpoint between two left-aligned headings.
            // Only extend this zone if its own same-line label is aligned to this heading
            // and the entire box ends before the next heading starts. Never bridge columns.
            if(!inZone&&at+1<row.size()&&b.x()>=hi&&!z.label.empty()&&
               z.evidence.l>=lo&&z.evidence.r<hi&&z.evidence.r<=b.l+1&&
               abs(z.evidence.l-h.r.l)<=18&&abs(z.evidence.y()-b.y())<=10&&
               b.r+4<heads[row[at+1]].r.l){
                inZone=true;alignedLabel=true;hi=heads[row[at+1]].r.l-4;
            }
        }
        candidates.push_back({{"text",h.text},{"rect",h.r.json()},{"distance",round((h.r.b-b.t)*10)/10},
            {"rowHeadings",int(row.size())},{"alignedLabel",alignedLabel},{"zone",row.size()>1?J::array({lo<-1e8?J(nullptr):J(lo),hi>1e8?J(nullptr):J(hi)}):J(nullptr)},{"inZone",inZone}});
        if(!inZone){blocked=true;continue;}
        if(h.r.b<top){top=h.r.b;chosen=int(i);rule=row.size()>1?"row-zone":"single-heading";zl=lo;zr=hi;}
    }
    // a lone heading in the left half does not reach a field that starts in the right half (it names its own column only)
    if(chosen>=0&&rule=="single-heading"&&heads[size_t(chosen)].r.r<p.width/2&&(z.evidence.r>z.evidence.l?z.evidence.l:b.l)>p.width/2){blocked=true;chosen=-1;rule="none";}
    // no heading of its own, but a heading sits above and to the side: do not read it as "no information"
    if(chosen<0)for(auto& h:heads)if(h.r.b>b.t-1&&h.r.l>=b.r&&h.r.b-b.t<120)blocked=true;
    string chosenUndef;
    if(chosen>=0){if(heads[size_t(chosen)].u)chosenUndef=heads[size_t(chosen)].text;else z.role=heads[size_t(chosen)].text;}
    J ev={{"role",z.role},{"rule",rule},{"candidates",candidates},{"crossZoneBlocked",blocked},
          {"label",{{"text",z.label},{"rect",z.evidence.r>z.evidence.l?z.evidence.json():J(nullptr)},{"distance",z.evidence.r>z.evidence.l?round((b.l-z.evidence.r)*10)/10:0.0}}}};
    if(chosen>=0&&chosenUndef.empty()){
        ev["heading"]={{"text",z.role},{"rect",heads[size_t(chosen)].r.json()},{"distance",round((heads[size_t(chosen)].r.b-b.t)*10)/10}};
        if(rule=="row-zone")ev["zone"]={zl<-1e8?J(nullptr):J(zl),zr>1e8?J(nullptr):J(zr)};
    }
    // a role word with no business definition (e.g. 委托人) never turns into the applicant
    if(!chosenUndef.empty())ev["undefinedRole"]={{"text",chosenUndef},{"rect",heads[size_t(chosen)].r.json()}};
    else if(!undef.empty()&&(chosen<0||undefAt.b<heads[size_t(chosen)].r.b))ev["undefinedRole"]={{"text",undef},{"rect",undefAt.json()}};
    z.roleEvidence=ev;
    return z;
}
// Find local rectangles even when several tables, broken borders or unrelated paths share a page.
vector<Box> localBoxes(Page& p,vector<Box>& lines){
    struct Segment{double pos,l,r;};vector<Segment> h,v;
    vector<Box> out;
    for(auto s:p.lines){
        if(abs(s.y-s.Y)<.65&&abs(s.x-s.X)>8)h.push_back({s.y,min(s.x,s.X),max(s.x,s.X)});
        if(abs(s.x-s.X)<.65&&abs(s.y-s.Y)>6)v.push_back({s.x,min(s.y,s.Y),max(s.y,s.Y)});
    }
    for(auto b:p.colors){
        if(b.t-b.b<=2&&b.r-b.l>8)h.push_back({b.y(),b.l,b.r});
        if(b.r-b.l<=2&&b.t-b.b>6)v.push_back({b.x(),b.b,b.t});
    }
    if(h.size()+v.size()>2400)return out;
    auto byPos=[](auto a,auto b){return a.pos<b.pos;};
    sort(h.begin(),h.end(),byPos);sort(v.begin(),v.end(),byPos);
    int budget=2500000;
    for(auto a:h){
        vector<Segment> divs;
        for(auto s:v)if(s.pos>=a.l-1.5&&s.pos<=a.r+1.5&&s.l<=a.pos+1.5&&s.r>a.pos+6)divs.push_back(s);
        bool border=false;
        for(auto s:v)if(s.pos>=a.l-1.5&&s.pos<=a.r+1.5&&s.l<=a.pos+1.5&&s.r>=a.pos-1.5)border=true;
        if(!border&&a.r-a.l>22&&a.r-a.l<p.width*.84&&a.pos+18<p.height)
            lines.push_back({a.l,a.pos+1,a.r,a.pos+18});
        for(size_t i=1;i<divs.size();i++){
            auto L=divs[i-1],R=divs[i];
            if(R.pos-L.pos<10)continue;
            for(auto t:h){
                if(--budget<0||out.size()>=1500)return out;
                if(t.pos-a.pos<8)continue;
                if(t.pos>min(L.r,R.r)+1.5)break;
                if(t.l<=L.pos+1.5&&t.r>=R.pos-1.5){out.push_back({L.pos,a.pos,R.pos,t.pos});break;}
            }
        }
    }
    return out;
}
#include "roles.inc"
#include "controls.inc"
#include "regions.inc"
#include "lattice.inc"
#include "structure.inc"
void analyse(Page& p,Document& doc,const Raster& img){
    vector<Box> blocked;
    if(!p.raw["widgets"].empty())indexNames(doc);
    for(auto& w:p.raw["widgets"])blocked.push_back(box(w["rect"]));
    auto intersects=[&](Box b){for(auto a:blocked)if(b.hits(a))return true;return false;};
    J curEv=nullptr;string curSrc,curNote;bool curFallback=false;vector<pair<string,string>> curNames;
    auto add=[&](Box b,string method,string label,string key,string section,int row,int idx,Box ref,J span){
        if(!valid(p,b)||p.fields.size()>=500)return;
        if(method!="widget"){
            if(intersects(b)||occupied(p,b)||!blank(img,b))return;
            blocked.push_back(b);
        }
        if(reserved(label)||reserved(section)){
            auto word=reservedWord(label).empty()?reservedWord(section):reservedWord(label);
            fieldLimit(p,b,"保护区 · "+section+label,"label","禁填词：" +word,"标签或所属区块含「"+word+"」，属于审批、合计或签署类区域");return;
        }
        if(!key.empty()&&!curEv.is_null()){
            auto clash=roleClash(curEv.value("role",string()),label,curNames);
            if(!clash.empty()){key.clear();curSrc="roleConflict";curNote=clash;}
        }
        if(label.empty())label="空白位置 "+to_string(p.fields.size()+1);
        string id="p"+to_string(p.index)+"_"+(idx>=0?"w"+to_string(idx):"s"+to_string(p.fields.size()));
        p.add(b,label,key,id,section,row);
        auto& f=p.fields.back();f["method"]=method;f["span"]=span;
        if(idx>=0)f["widgetIndex"]=idx;
        if(!curEv.is_null()){f["roleEvidence"]=curEv;f["keySource"]=key.empty()&&curSrc!="none"?curSrc:curSrc;f["fallback"]=curFallback;if(!curNote.empty())f["bindNote"]=curNote;
            if(key.empty()&&curSrc.empty())f["keySource"]="none";}
        curEv=nullptr;curSrc.clear();curNote.clear();curFallback=false;curNames.clear();
        if(ref.r>ref.l)f["labelRect"]=ref.json();
    };
    J unit={1,1};
    for(auto& w:p.raw["widgets"]){
        Box b=box(w["rect"]);auto ctx=context(p,b);string name=w["name"],alt=w["alternate"];
        auto code=widgetReason(w,p.width,p.height);auto duplicate=duplicateReason(doc.occurrences,name);
        if(code.empty())code=duplicate;
        if(code.empty()&&(reserved(name)||reserved(alt)||reserved(ctx.label)||reserved(ctx.role)))code="reserved";
        if(code.empty()&&occupied(p,b))code="occupied";
        w["reasonCode"]=code;w["duplicate"]=duplicate;
        if(!code.empty()&&offerControl(p,w,duplicate,reserved(name)||reserved(alt)||reserved(ctx.label)||reserved(ctx.role)))continue;
        if(!code.empty()){
            string src=code=="reserved"?"label":code=="occupied"?"occupied":(code=="samePage"||code=="sharedPages")?"fieldName":"widgetFlag";
            string word=code=="reserved"?[&]{for(auto s:{name,alt,ctx.label,ctx.role}){auto x=reservedWord(s);if(!x.empty())return x;}return string();}():string();
            fieldLimit(p,b,widgetMessage(code)+" · "+name+actions::suffix(w),src,code=="reserved"?"禁填词：" +word:code,widgetMessage(code));
            p.locks.back()["reasonCode"]=code;p.locks.back()["widget"]=w["index"];continue;
        }
        string key=keyOf(ctx.label,ctx.role),fallback=keyOf(name,ctx.role);
        if(fallback.empty())fallback=keyOf(alt,ctx.role);
        string src=key.empty()?"none":"label",note;bool usedFallback=false;
        if(key.empty()){
            key=fallback;if(!fallback.empty()||ctx.label.empty()){ctx.label=alt.empty()?name:alt;ctx.evidence={};}
            if(!key.empty()){src="fieldName";usedFallback=true;note="标签未识别，使用备用域名/说明回退："+(keyOf(name,ctx.role).empty()?alt:name);}
        }
        else if(!fallback.empty()&&fallback!=key){
            key.clear();src="conflict";note="标签推出的键与域名推出的键不一致，不自动填，请用户确认";
            auto rc=roleClash(ctx.role,ctx.label,{{"域名",name},{"备用名",alt}});if(!rc.empty()){src="roleConflict";note=rc;}
        }
        curNames={{"域名",name},{"备用名",alt}};
        curEv=ctx.roleEvidence;curSrc=src;curNote=note;curFallback=usedFallback;
        add(b,"widget",ctx.label.empty()?name:ctx.label,key,ctx.role,0,w["index"],ctx.evidence,unit);
    }
    if(p.glyphs.size()>10000||p.runs.size()>3500||p.lines.size()>2800){p.raw["limited"]=true;return;}
    // First try evidence-based layouts. A partially matched schema never releases its declarations.
    if(p.raw["widgets"].empty()&&p.lines.size()<=1200){
        Page trial=p;
        try{
            grid(trial);p.grid=trial.grid;
            if(trial.at(0,0).text=="序号"){
                int seq=1;
                for(int i=1;i<trial.n;i++)if(digits(trial.at(i,0).text)){seq=stoi(trial.at(i,0).text);break;}
                detail(trial,J::array(),seq);
            }else pairs(trial);
            for(auto& l:trial.locks){p.locks.push_back(l);blocked.push_back(box(l["rect"]));}
            for(auto& f:trial.fields){
                Box b=box(f["rect"]);string k=f["key"];int row=0;
                if(!f["records"].empty()){
                    row=f["records"][0];if(f["records"].size()>1)k="";else if(expense.count(k))k="records[]."+expense.at(k);else if(k.find("agenda.")!=0)k="";
                }
                add(b,"grid",f["label"],k,f["section"],row,-1,f.contains("labelRect")?box(f["labelRect"]):Box{},f["span"]);
            }
        }catch(const Unresolved& u){p.raw["gridNote"]=u.reason;}
        Page base=p;base.fields.clear();base.locks.clear();
        try{
            basic(base,J::object());
            for(auto& l:base.locks){auto b=box(l["rect"]);if(!intersects(b)){p.locks.push_back(l);blocked.push_back(b);}}
            for(auto& f:base.fields){
                Box b=box(f["rect"]);auto old=p.fields.size();
                add(b,f.contains("anchorX")?"anchor":"box",f["label"],f["key"],f["section"],f["row"],-1,{},unit);
                if(old<p.fields.size()&&f.contains("anchorX"))p.fields.back()["anchorX"]=f["anchorX"];
            }
        }catch(const Unresolved&){}
    }
    vector<Box> under;
    auto boxes=localBoxes(p,under);
    auto propose=[&](Box b,string method){
        if(!valid(p,b)||b.t-b.b>min(200.,p.height*.7)||intersects(b))return;
        auto ctx=context(p,b);string k=keyOf(ctx.label,ctx.role);
        if(method=="line"&&(ctx.label.empty()||abs(ctx.evidence.y()-b.y())>12||ctx.evidence.r>b.l+2))return;
        if(method=="cell"&&p.grid.empty()&&ctx.label.empty()&&b.r-b.l>p.width*.88)return;
        curEv=ctx.roleEvidence;curSrc=k.empty()?"none":"label";
        add(b,method,ctx.label,k,ctx.role,0,-1,ctx.evidence,unit);
    };
    for(auto b:boxes)propose(b,"cell");
    for(auto b:p.boxes)propose(b,"box");
    for(auto b:under)propose(b,"line");
    // Typed underscore runs often share a text object with the label.
    for(size_t i=0;i<p.glyphs.size();){
        auto underscore=[](auto& t){return t.text=="_"||t.text=="＿";};
        if(!underscore(p.glyphs[i])){++i;continue;}
        size_t first=i;auto b=p.glyphs[i++].rect;
        while(i<p.glyphs.size()&&underscore(p.glyphs[i])&&abs(p.glyphs[i].rect.y()-b.y())<2&&
            p.glyphs[i].rect.l>=b.l&&p.glyphs[i].rect.l<b.r+4){
            b.r=max(b.r,p.glyphs[i].rect.r);b.t=max(b.t,p.glyphs[i].rect.t);i++;
        }
        if(i-first<3||b.r-b.l<15)continue;
        Box area{b.l,b.t+.7,b.r,b.t+16.7};
        string caption;
        for(size_t j=first;j>0&&first-j<24;j--){
            auto& x=p.glyphs[j-1];
            if(abs(x.y-p.glyphs[first].y)>3||underscore(x)||b.l-x.rect.r>120||x.rect.r>b.l+1)break;
            caption=x.text+caption;
        }
        auto ctx=context(p,area);
        if(caption.empty())caption=ctx.label;
        curEv=ctx.roleEvidence;curSrc="label";
        add(area,"underline",caption,keyOf(caption,ctx.role),ctx.role,0,-1,b,unit);
    }
    // Only labels followed by a literal colon get a free-text proposal.
    for(auto& t:p.runs){
        auto s=wide(t.text);
        if(s.empty()||(s.back()!=L':'&&s.back()!=L'：')||keyOf(t.text).empty())continue;
        auto r=t.rect;double end=min(r.r+165,p.width-8);
        for(auto& u:p.runs)if(u.rect.l>r.r&&abs(u.rect.y()-r.y())<9)end=min(end,u.rect.l-3);
        Box b{r.r+3,r.y()-9,end,r.y()+9};if(end-b.l>30)propose(b,"label");
    }
    for(auto& f:p.fields){
        string k=f["key"];
        if(k.rfind("applicant.",0)==0)f["key"]="person."+k.substr(10);
        if(k.rfind("emergencyContact.",0)==0)f["key"]="other."+k.substr(17);
        if(k.find("records[].")==0&&f["row"]==0){
            auto b=box(f["rect"]);int row=1;
            for(auto& t:p.fields)if(t["key"]==k&&box(t["rect"]).y()>b.y()+4&&abs(box(t["rect"]).x()-b.x())<3)row++;
            f["row"]=row;
        }
    }
    bindGuards(p);
    p.raw["structure"]=structure::apply(p,img);
    map<string,int> counts;
    for(auto& f:p.fields){
        string key=f["key"];
        if(key.find("records[].")==0&&f["row"]==0)f["key"]="";
        counts[f["key"].get<string>()+"#"+to_string(f["row"].get<int>())]++;
    }
    for(auto& f:p.fields){
        string key=f["key"];
        if(counts[key+"#"+to_string(f["row"].get<int>())]>1||key.empty()||f["section"]=="人员信息"){
            if(counts[key+"#"+to_string(f["row"].get<int>())]>1&&!key.empty()&&!f.contains("bindNote")){
                f["bindNote"]="同页有多处映射到「"+key+"」，无法判断是谁的字段，清空并询问用户";f["keySource"]="ambiguous";
            }
            f["key"]="";f["review"]=true;
        }
    }
}
#include "manual.inc"
#include "tables.inc"
#include "appearance.inc"
} // namespace userpdf
namespace userpdf{
J adviceAll(const J& q,const map<int,Page>& pages){
    J out=reviewAdvice(q,nullptr);if(!q.contains("modelAdvice"))return out;
    out["items"]=J::array();
    for(auto& [i,p]:pages){auto one=reviewAdvice(q,&p);for(auto it:one["items"]){it["page"]=i;out["items"].push_back(it);}}
    // an item counts as locked when any submitted page locks it
    return out;
}}
#include "classify.inc"
J importPDF(const J& q,const Bytes& in){
    using namespace userpdf;
    Document doc(in);doc.init(true);
    int total=FPDF_GetPageCount(doc.d),index=q.value("page",0);
    check(index>=0&&index<total,"页码超出文档");
    J result={{"engine","PDFium + C++17"},{"llmCalls",0},{"sourceHash",q.at("hash")},{"page",index},{"pageCount",total}};
    if(!q.contains("plans")){
        doc.page(index);Page p=extract(doc,index);Raster img(doc.p,doc.f);
        auto why=policy(p,doc);
        if(why.empty())analyse(p,doc,img);
        for(auto& w:p.raw["widgets"])
            if(w["fieldType"]==FPDF_FORMFIELD_TEXTFIELD||w["fieldType"]==FPDF_FORMFIELD_COMBOBOX)w["appearance"]=appear::side(doc,index,w["index"]);
        result["controls"]=p.controls;result["fields"]=p.fields;result["targets"]=p.locks;result["raw"]=p.raw;result["grid"]=p.grid;
        completeLimits(p);result["limits"]=p.limits;result["limitSummary"]=limitSummary(p,why);result["modelAdvice"]=reviewAdvice(q,&p);
        result["targets"]=p.locks;
        result["logicalTables"]=logicalTables(p,why);
        result["blocked"]=why;result["image"]=img.png();
        result["regions"]=regions::classify(p,doc.p,img);
        J one=J::object();one[to_string(index)]=validate::page(p.raw["widgets"],index);
        result["validation"]=validate::summary(one,total,false);
        result["classification"]=classify::forPage(doc,p,why,index);
        return result;
    }
    check(q.at("sourceHash")==q.at("hash"),"文档已改变，请重新分析");
    const auto& plans=q.at("plans");
    check(plans.is_array()&&!plans.empty()&&plans.size()<=size_t(total),"提交页数错误");
    const bool dry=q.value("dryRun",false);
    J writes=J::array();wstring chars;map<int,Page> pages;set<string> widgetNames;map<string,int> groupTicks;
    auto style=q.value("style",J::object());check(style.is_object(),"样式无效");style.erase("lab");validateFormat(style);size_t pixels=0;
    for(auto& plan:plans){
        int i=plan.at("page");check(i>=0&&i<total&&!pages.count(i),"提交页码重复或越界");
        doc.page(i);auto p=extract(doc,i);Raster img(doc.p,doc.f);
        auto why=policy(p,doc);check(why.empty(),why);analyse(p,doc,img);
        manual(p,img,plan.value("manual",J::array()));
        auto edits=plan.at("edits");check(edits.is_object()&&(dry||!edits.empty()),"本页没有填写内容");
        for(auto& c:p.controls)p.fields.push_back(c);
        auto formats=plan.value("styles",J::object());check(formats.is_object(),"逐格样式无效");
        vector<Box> used;
        map<int,map<string,long long>> ledger;
        for(auto f:p.fields){
            string id=f["id"],key=f["key"];
            if(!edits.contains(id))continue;
            auto b=box(f["rect"]);
            for(auto a:used)check(!b.hits(a),"同一位置有多份内容，请取消重复输入");
            used.push_back(b);
            if(f["method"]=="glyphBox"){
                auto& e=edits.at(id);
                check(e.is_object()&&e.value("kind",string())=="mark"&&e.value("mark",string())=="tick"&&e.value("confirmed",false)==true,"勾选框只接受已人工确认的对勾标记");
                string g=to_string(i)+":"+to_string(f["group"].get<int>());
                check(++groupTicks[g]<=1||f["groupType"]!="exclusive","互斥组只能勾选一项");
                f["text"]="[mark]";edits.erase(id);writes.push_back(std::move(f));continue;
            }
            if(f["method"]!="widget"&&edits.at(id).is_object()){
                check(key.empty(),"请在空白图片框或手动画框内插图");
                queuePicture(f,edits.at(id),pixels);edits.erase(id);writes.push_back(std::move(f));continue;
            }
            check(f.contains("control")||edits.at(id).is_string(),"该位置只接受文字内容");
            string s=f.contains("control")?controlInput(f,edits.at(id)):edits.at(id).get<string>();edits.erase(id);
            auto t=wide(s);
            check(!t.empty()&&t.size()<=256&&t.find_first_not_of(L" ")!=wstring::npos,"单格限 1–256 个字符");
            for(auto c:t)check(c>=32&&(c<0xd800||c>0xdfff),"仅支持单行文字，暂不支持表情和增补字符");
            if(key=="person.age"||key=="other.age")check(digits(s)&&stoi(s)<=130,"年龄应在 0–130 岁");
            if(key=="records[].qty"||key=="records[].price"||key=="records[].amount")ledger[f["row"].get<int>()][key.substr(10)]=cents(s);
            if(f["method"]=="widget"){
                for(auto& w:p.raw["widgets"])if(w["index"]==f.at("widgetIndex")){
                    check(widgetNames.insert(w["name"].get<string>()).second,"跨页同名控件需要人工确认");
                    if(f.contains("checked")||f.contains("selectedIndex"))continue;
                    double width=0,pt=w["fontSize"];if(pt<=0)pt=8;
                    for(auto c:t)width+=c>127?pt:pt*.57;
                    check(width<=b.r-b.l-2&&b.t-b.b>=pt,"控件容量不足，请缩短内容");
                }
            }else {
                chars+=t;auto options=style;
                if(formats.contains(id)){validateFormat(formats.at(id));options.update(formats.at(id));formats.erase(id);}
                f["style"]=options;
            }
            f["text"]=s;writes.push_back(f);
        }
        check(formats.empty(),"存在无效或未填写位置的样式");
        check(edits.empty(),"包含未识别、不可写或已失效的字段");
        for(auto& [row,m]:ledger)if(m.size()==3)check((m.at("qty")*m.at("price")+50)/100==m.at("amount"),"明细金额与数量、单价不符");
        check(writes.size()<=2000,"单次填写超过 2000 格");
        p.glyphs.clear();p.cells.clear();p.lines.clear();p.runs.clear();
        p.raw=J{{"widgets",p.raw["widgets"]}};pages.emplace(i,std::move(p));
    }
    // Preflight above rebuilt the document-wide binding index from the source bytes.
    Bytes data;FPDF_FONT font=nullptr;
    if(!chars.empty()){
        data=subset(chars);font=FPDFText_LoadFont(doc.d,data.data(),uint32_t(data.size()),FPDF_FONT_TRUETYPE,1);
        check(font,"中文字库加载失败");
    }
    for(auto& [i,p]:pages){
        doc.page(i);bool changed=false;
        for(auto& w:writes)if(w["page"]==i){
            if(w["method"]=="widget"){
                writeControl(doc,w);
            }else {if(w["method"]=="glyphBox")drawTick(doc,w);else if(w.contains("image"))embedPicture(doc,w);else placeStatic(doc,font,w);changed=true;}
        }
        if(changed)check(FPDFPage_GenerateContent(doc.p),"页面更新失败");
    }
    if(dry){
        if(font)FPDFFont_Close(font);
        J ids=J::array();for(auto& [i,p]:pages)for(auto& f:p.fields)if(f["method"]=="manual")ids.push_back(f["id"]);
        return {{"engine","PDFium + C++17"},{"llmCalls",0},{"dryRun",true},{"ok",true},{"frames",ids},{"checked",writes.size()},{"saved",false},{"modelAdvice",adviceAll(q,pages)}};
    }
    auto bytes=doc.save();if(font)FPDFFont_Close(font);
    Document before(in),after(bytes);before.init(true);after.init(true);
    check(FPDF_GetPageCount(after.d)==total&&FPDF_GetFormType(after.d)==FPDF_GetFormType(doc.d),"副本结构变化");
    J checks={{"reopenedText",J::object()},{"pdfiumDelta",{{"outsideChangedPixels",0}}}};
    J fontItems=J::array();
    for(auto& [i,p]:pages){
        before.page(i);after.page(i);Raster a(before.p,before.f),b(after.p,after.f);
        verify(p,after,writes,a,b,checks,false);
        for(auto& w:writes){
            if(w["page"]!=i||w["method"]!="widget"||w.contains("checked")||w.contains("selectedIndex")||!w.contains("widgetIndex"))continue;
            int wi=w["widgetIndex"];string text=w["text"];bool cjk=appear::hasCJK(text);
            J item={{"id",w["id"]},{"page",i},{"widgetIndex",wi},{"written",text.substr(0,40)},{"hasCJK",cjk},
                {"before",appear::side(before,i,wi)},{"after",appear::side(after,i,wi)}};
            auto r=box(w["rect"]);
            long inkBefore=appear::ink(a,r),inkAfter=appear::ink(b,r);
            item["ink"]={{"before",inkBefore},{"after",inkAfter},{"grew",inkAfter>inkBefore}};
            string why;item["verdict"]=appear::verdict(item["after"],cjk,why);item["reason"]=why;
            fontItems.push_back(item);
        }
        if(i==index)result["image"]=b.png();
    }
    J validated=J::object();
    for(auto& [i,p]:pages){
        map<int,J> edited;
        for(auto& w:writes)if(w["page"]==i&&w["method"]=="widget"){
            bool filled=w.contains("checked")?w["checked"]==true:w.contains("selectedIndex")?true:!w.value("text",string()).empty();
            edited[w.at("widgetIndex").get<int>()]={{"filled",filled}};
        }
        validated[to_string(i)]=validate::page(p.raw["widgets"],i,&edited);
    }
    result["validation"]=validate::summary(validated,total,true);
    {
        map<string,int> by;for(auto& it:fontItems)by[it["verdict"].get<string>()]++;
        result["fontEvidence"]={{"scope","native-text-widget-appearance"},{"items",fontItems},{"summary",by},
            {"renderCheck","同一页写前/写后在控件矩形内的深色像素数；写入后应增加"},
            {"crossDevice","未实测：第二台字体环境不同的设备与打印机需实机核对，本结果只证明保存文件内的字体资源与嵌入状态"},
            {"authority","C++ 原始读取器读文件字节；PDFium 只负责渲染对照；模型不参与"}};
    }
    result["modelAdvice"]=adviceAll(q,pages);
    result["pdf"]=enc(bytes);result["writes"]=writes;result["checks"]=checks;
    return result;
}
