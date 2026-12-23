// P033: read-only logical table export. It only restates what grid() rebuilt from stroked edges; it never writes,
// never widens the writable range, and never invents a cell for a broken lattice.
J logicalTables(const Page& p,const string& blockedWhy){
    J out={{"protocol","pdfkit.logical-table/1"},{"scope","imported-page"},{"generic",false},{"page",p.index},
           {"writeScope","unchanged"},{"tables",J::array()},{"strokeCount",int(p.lines.size())}};
    auto status=[&](const string& s,const string& why){out["status"]=s;out["reason"]=why;return out;};
    if(!blockedWhy.empty())return status("notAttempted","本页已整页只读，未做表格恢复："+blockedWhy);
    if(!p.raw.at("widgets").empty())return status("notAttempted","本页含原生控件，直接使用控件证据，不做线框恢复");
    if(p.raw.value("limited",false)||p.lines.size()>1200)return status("notAttempted","页面对象过多（线段>"+to_string(1200)+"或已限流），未做表格恢复");
    // v0.7.0: region tables rebuilt from ruling lines (strokes and thin fills). The old single logical table below is kept as is.
    J regions=J::array();
    {
        auto R=lattice::build(p);
        for(auto& t:R.tables)regions.push_back({{"rect",t.r.json()},{"rows",t.rows},{"cols",t.cols},{"cells",t.cells.size()}});
    }
    out["regionTables"]=regions;out["regionTableCount"]=regions.size();
    if(p.grid.empty()&&p.lines.empty())return status("none","本页没有描边线段，未发现表格");
    if(p.grid.empty()){
        if(p.raw.contains("gridNote"))return status("failed","表线未能恢复："+p.raw["gridNote"].get<string>()+"。未生成任何格子");
        return status("none","本页没有可用的描边线框，未发现表格");
    }
    set<double> xs,ys;double area=0;J cells=J::array();
    for(auto& g:p.grid){
        auto b=box(g["rect"]);xs.insert(b.l);xs.insert(b.r);ys.insert(b.b);ys.insert(b.t);
        area+=(b.r-b.l)*(b.t-b.b);
    }
    vector<double> colEdges(xs.begin(),xs.end()),rowEdges(ys.rbegin(),ys.rend());
    double full=(colEdges.back()-colEdges.front())*(rowEdges.front()-rowEdges.back());
    int rows=int(rowEdges.size())-1,cols=int(colEdges.size())-1;
    bool covered=abs(area-full)<=full*.002+.5;
    // rows/columns get their own ids; a cell lists the row and column ids it spans. Uniqueness is page + local id (uid).
    string pre="p"+to_string(p.index+1)+":";
    J rowList=J::array(),colList=J::array();
    for(int i=0;i<rows;i++)rowList.push_back({{"id","t1.r"+to_string(i+1)},{"uid",pre+"t1.r"+to_string(i+1)},{"index",i},{"top",rowEdges[size_t(i)]},{"bottom",rowEdges[size_t(i+1)]}});
    for(int j=0;j<cols;j++)colList.push_back({{"id","t1.c"+to_string(j+1)},{"uid",pre+"t1.c"+to_string(j+1)},{"index",j},{"left",colEdges[size_t(j)]},{"right",colEdges[size_t(j+1)]}});
    for(auto& g:p.grid){
        J spanRows=J::array(),spanCols=J::array();
        for(int i=0;i<g["rs"].get<int>();i++)spanRows.push_back("t1.r"+to_string(g["r"].get<int>()+i+1));
        for(int j=0;j<g["cs"].get<int>();j++)spanCols.push_back("t1.c"+to_string(g["c"].get<int>()+j+1));
        string id="t1.r"+to_string(g["r"].get<int>()+1)+".c"+to_string(g["c"].get<int>()+1);
        cells.push_back({{"id",id},{"uid",pre+id},{"tableId","t1"},{"rowId","t1.r"+to_string(g["r"].get<int>()+1)},{"colId","t1.c"+to_string(g["c"].get<int>()+1)},{"rowIds",spanRows},{"colIds",spanCols},{"r",g["r"]},{"c",g["c"]},{"rowSpan",g["rs"]},{"colSpan",g["cs"]},{"rect",g["rect"]},
            {"text",g["text"]},{"page",p.index},{"merged",g["rs"].get<int>()>1||g["cs"].get<int>()>1},
            {"evidence","pdfium-stroked-edges"}});
    }
    J semantic={{"status","unattempted"},{"reason",""}};
    if(p.raw.contains("gridNote")){semantic["status"]="unresolved";semantic["reason"]=p.raw["gridNote"];}
    else if(!p.fields.empty())semantic["status"]="resolved";
    out["idScope"]="page+local";
    out["tables"].push_back({{"id","t1"},{"uid",pre+"t1"},{"rowList",rowList},{"colList",colList},{"rows",rows},{"cols",cols},{"rowEdges",rowEdges},{"colEdges",colEdges},
        {"cells",cells},{"cellCount",int(cells.size())},{"coverage",{{"cellArea",area},{"tableArea",full},{"complete",covered}}},
        {"evidence",{{"source","pdfium-stroked-edges"},{"strokeCount",int(p.lines.size())}}},{"semantic",semantic}});
    if(covered&&regions.size()>1){
        // an isolated block can be perfectly closed and still be a small part of the page
        Box tb={colEdges.front(),rowEdges.back(),colEdges.back(),rowEdges.front()};int outside=0;
        for(auto& t:regions){auto r=box(t["rect"]);if(!(r.l>=tb.l-2&&r.r<=tb.r+2&&r.b>=tb.b-2&&r.t<=tb.t+2))outside++;}
        out["outsideTables"]=outside;
        if(outside>0)return status("incomplete","本页另有 "+to_string(outside)+" 个线框区域不在这张表内，这张表只是其中一块，不能当作整页完整；各区域见 regionTables");
    }
    if(covered)return status("complete","线框恢复完整；合并格只导出一次，rowSpan/colSpan 为实测");
    return status("incomplete","格子面积与表格外框不符，结构不完整，仅供查看，不可当作完整表");
}
