/** Filter by local calendar dates. Endpoints are inclusive. */
function crmPeriod(records,range,now,{mode:_perfHistMode,start:_perfHistStart,end:_perfHistEnd,year:_perfHistYear,month:_perfHistMonth}){
    const thisYear=now.getFullYear(),thisMonth=now.getMonth();
    return records.filter(function(r) {
        if (!r.date) return false;
        var d = new Date(r.date + 'T00:00:00');
        if (range === 'month') return d.getFullYear() === thisYear && d.getMonth() === thisMonth;
        if (range === 'quarter') { var q = Math.floor(thisMonth / 3); return d.getFullYear() === thisYear && Math.floor(d.getMonth() / 3) === q; }
        if (range === 'year') return d.getFullYear() === thisYear;
        if (range === 'history') {
            if (_perfHistMode === 'range') {
                if (_perfHistStart && r.date < _perfHistStart) return false;
                if (_perfHistEnd && r.date > _perfHistEnd) return false;
                return true;
            }
            if (d.getFullYear() !== _perfHistYear) return false;
            if (_perfHistMonth !== 'all' && d.getMonth() !== parseInt(_perfHistMonth)) return false;
            return true;
        }
        return true;
    });
}
