export const getTrueIpoStatus = (ipo: any): string => {
  const status = ipo.status;

  if (ipo.openDateIso && ipo.closeDateIso && (status === 'active' || status === 'upcoming')) {
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    if (ipo.closeDateIso < today) return 'closed';
    return ipo.openDateIso <= today ? 'active' : 'upcoming';
  }
  
  if (ipo.openDate && ipo.closeDate && (status === 'active' || status === 'upcoming')) {
    const currentYear = new Date().getFullYear();
    const openDate = new Date(`${ipo.openDate} ${currentYear}`);
    const closeDate = new Date(`${ipo.closeDate} ${currentYear}`);
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    if (!isNaN(closeDate.getTime())) {
      if (closeDate < today) {
        return 'closed'; // Past the close date
      }
    }
    
    if (!isNaN(openDate.getTime()) && !isNaN(closeDate.getTime())) {
      if (openDate <= today && closeDate >= today && status === 'upcoming') {
        return 'active'; // Currently open
      }
      if (openDate > today && status === 'active') {
        return 'upcoming'; // Not yet open
      }
    }
  }
  
  return status;
};

export const filterTrueActiveIpos = (ipos: any[]) => {
  return ipos.filter(ipo => getTrueIpoStatus(ipo) === 'active');
};

export const filterTrueUpcomingIpos = (ipos: any[]) => {
  return ipos.filter(ipo => getTrueIpoStatus(ipo) === 'upcoming');
};
