import { ClubMember, EventRSVP } from '../types/auth';

// Excel and PDF files made in the browser. The libraries are large, so they load only when used.

const MEMBER_HEADERS = ['Name', 'Email', 'Role', 'Board Type', 'Academic Year', 'Year Joined'];

const memberSheet = async (rows: (string | number)[][]): Promise<Blob> => {
    const { default: ExcelJS } = await import('exceljs');
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Members');
    sheet.columns = MEMBER_HEADERS.map((header) => ({ header, width: header === 'Email' ? 32 : 18 }));
    sheet.addRows(rows);
    return new Blob([await workbook.xlsx.writeBuffer()], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
};

/** An example file for the member import. */
export const memberTemplate = (): Promise<Blob> =>
    memberSheet([
        ['John Doe', 'john@walchandsangli.ac.in', 'Member', 'member', 'FY', '2026'],
        ['Jane Smith', 'jane@walchandsangli.ac.in', 'Coordinator', 'executive', 'SY', '2025'],
    ]);

export const membersToExcel = (members: ClubMember[]): Promise<Blob> =>
    memberSheet(
        members.map((m) => [m.name, m.email, m.role, m.boardType, m.academicYear || '', new Date(m.joinedAt).getFullYear()])
    );

export const attendancePdf = async (title: string, rsvps: EventRSVP[]): Promise<Blob> => {
    const { jsPDF } = await import('jspdf');
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const fit = (text: string, width: number) => {
        if (doc.getTextWidth(text) <= width) return text;
        let short = text;
        while (short && doc.getTextWidth(`${short}...`) > width) short = short.slice(0, -1);
        return `${short}...`;
    };

    doc.setFontSize(18);
    const heading: string[] = doc.splitTextToSize(`Attendance Report: ${title}`, 495);
    doc.text(heading, 50, 60);
    let y = 60 + heading.length * 22;
    doc.setFontSize(11);
    doc.text(`Total Registered: ${rsvps.length}`, 50, y);
    y += 30;
    doc.setFont('helvetica', 'bold');
    doc.text('Name', 50, y);
    doc.text('Email', 230, y);
    doc.text('Status', 480, y);
    doc.line(50, y + 6, 545, y + 6);
    doc.setFont('helvetica', 'normal');
    doc.setDrawColor(224);
    for (const rsvp of [...rsvps].sort((a, b) => a.name.localeCompare(b.name))) {
        y += 22;
        if (y > 790) {
            doc.addPage();
            y = 60;
        }
        const status = rsvp.attendance || 'pending';
        doc.text(fit(rsvp.name, 170), 50, y);
        doc.text(fit(rsvp.email, 240), 230, y);
        doc.text(status.charAt(0).toUpperCase() + status.slice(1), 480, y);
        doc.line(50, y + 6, 545, y + 6);
    }
    return doc.output('blob');
};

export const triggerBlobDownload = (blob: Blob, filename: string): void => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
};
