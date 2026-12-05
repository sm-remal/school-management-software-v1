import { escapeHtml } from "@/features/results/types/result-report.types";

// Student and staff ID cards (approved 2026-12-01). See docs/ID_CARDS.md.

type CardHolder = "STUDENT" | "EMPLOYEE";

type CardSummary = Readonly<{
  id: string;
  cardNo: string;
  isDuplicate: boolean;
  printCount: number;
  issuedAt: string;
}>;

type StudentCardRow = Readonly<{
  studentId: string;
  studentNumber: string;
  fullName: string;
  className: string;
  sectionName: string | null;
  rollNumber: string | null;
  hasPhoto: boolean;
  card: CardSummary | null;
}>;

type StudentCardList = Readonly<{
  academicYear: Readonly<{ id: string; name: string; validUntil: string }>;
  students: readonly StudentCardRow[];
}>;

type EmployeeCardRow = Readonly<{
  employeeId: string;
  employeeNo: string;
  fullName: string;
  designationName: string | null;
  departmentName: string | null;
  hasPhoto: boolean;
  card: CardSummary | null;
}>;

type CardCommon = Readonly<{
  cardNo: string;
  isDuplicate: boolean;
  organizationName: string;
  branchName: string;
  branchAddress: string | null;
  branchPhone: string | null;
}>;

type StudentCardSnapshot = CardCommon &
  Readonly<{
    holderType: "STUDENT";
    studentNumber: string;
    fullName: string;
    fullNameBn: string | null;
    bloodGroup: string | null;
    academicYearName: string;
    className: string;
    sectionName: string | null;
    rollNumber: string | null;
    fatherName: string | null;
    guardianPhone: string | null;
    address: string | null;
    validUntil: string;
  }>;

type EmployeeCardSnapshot = CardCommon &
  Readonly<{
    holderType: "EMPLOYEE";
    employeeNo: string;
    fullName: string;
    designationName: string | null;
    departmentName: string | null;
    phone: string | null;
    joiningDate: string | null;
    bloodGroup: string | null;
  }>;

type CardSnapshot = StudentCardSnapshot | EmployeeCardSnapshot;

type PrintedCard = Readonly<{
  id: string;
  holderId: string;
  hasPhoto: boolean;
  printCount: number;
  snapshot: CardSnapshot;
}>;

const MAX_PRINT = 100;
const CARDS_PER_ROW = 3;
const CARDS_PER_PAGE = 9;
const BAND = "#0f5132";

const longDate = (value: string | null): string =>
  value
    ? new Date(`${value.slice(0, 10)}T00:00:00.000Z`).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      })
    : "";

const text = (value: string | null | undefined): string => (value ? escapeHtml(value) : "—");

const row = (label: string, value: string | null | undefined): string =>
  `<tr><th>${escapeHtml(label)}</th><td>${text(value)}</td></tr>`;

const header = (card: CardSnapshot, logo: string | null): string => `<div class="band">
${logo ? `<img class="logo" alt="" src="${escapeHtml(logo)}">` : ""}
<div><b>${escapeHtml(card.organizationName)}</b><span>${escapeHtml(card.branchName)}</span></div>
</div>`;

const front = (card: CardSnapshot, logo: string | null, photo: string | null): string => {
  const details =
    card.holderType === "STUDENT"
      ? [
          row("ID", card.studentNumber),
          row("Class", card.className),
          row("Section", card.sectionName),
          row("Roll", card.rollNumber),
          row("Year", card.academicYearName),
          row("Blood", card.bloodGroup),
        ].join("")
      : [
          row("ID", card.employeeNo),
          row("Designation", card.designationName),
          row("Department", card.departmentName),
          row("Blood", card.bloodGroup),
        ].join("");
  return `<div class="card">
${header(card, logo)}
<p class="kind">${card.holderType === "STUDENT" ? "Student ID card" : "Staff ID card"}</p>
${photo ? `<img class="photo" alt="" src="${escapeHtml(photo)}">` : '<span class="photo empty">Photo</span>'}
<p class="name">${escapeHtml(card.fullName)}</p>
${card.holderType === "STUDENT" && card.fullNameBn ? `<p class="name-bn">${escapeHtml(card.fullNameBn)}</p>` : ""}
<table>${details}</table>
<div class="foot">${escapeHtml(card.cardNo)}${card.isDuplicate ? " · DUPLICATE" : ""}</div>
</div>`;
};

const back = (card: CardSnapshot, qr: string | null): string => {
  const details =
    card.holderType === "STUDENT"
      ? [
          row("Father", card.fatherName),
          row("Guardian phone", card.guardianPhone),
          row("Address", card.address),
          row("Valid until", longDate(card.validUntil)),
        ].join("")
      : [row("Phone", card.phone), row("Joined", longDate(card.joiningDate))].join("");
  const contact = [card.branchAddress, card.branchPhone ? `Phone: ${card.branchPhone}` : null].filter(Boolean).join(", ");
  return `<div class="card back">
<div class="band thin"></div>
<table>${details}</table>
<div class="return"><b>If found, please return to:</b><br>${escapeHtml(card.organizationName)}, ${escapeHtml(card.branchName)}${
    contact ? `<br>${escapeHtml(contact)}` : ""
  }</div>
${qr ? `<div class="qr">${qr}</div>` : ""}
<div class="sign"><span>Head of institution</span></div>
<div class="foot">${escapeHtml(card.cardNo)}${card.isDuplicate ? " · DUPLICATE" : ""}</div>
</div>`;
};

// Pages of nine cards: a front page, then its back page with each row in
// reverse, so the backs line up when the sheet is printed on both sides
// (flipped on the long edge).
const pagesOf = <T>(items: readonly T[], size: number): T[][] => {
  const pages: T[][] = [];
  for (let index = 0; index < items.length; index += size) pages.push(items.slice(index, index + size));
  return pages;
};

const backOrder = <T>(page: readonly T[]): (T | null)[] =>
  pagesOf(page, CARDS_PER_ROW).flatMap((line) => {
    const padded: (T | null)[] = [...line];
    while (padded.length < CARDS_PER_ROW) padded.push(null);
    return padded.reverse();
  });

const idCardsHtml = (
  cards: readonly PrintedCard[],
  logo: string | null,
  photos: ReadonlyMap<string, string>,
  // Inline SVG QR codes by card id, when the public /verify page is set up.
  qrs: ReadonlyMap<string, string> = new Map(),
): string => {
  const pages = pagesOf(cards, CARDS_PER_PAGE)
    .map(
      (page) =>
        `<section class="sheet">${page
          .map((card) => front(card.snapshot, logo, photos.get(card.holderId) ?? null))
          .join("\n")}</section>
<section class="sheet">${backOrder(page)
          .map((card) => (card ? back(card.snapshot, qrs.get(card.id) ?? null) : '<div class="card blank"></div>'))
          .join("\n")}</section>`,
    )
    .join("\n");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>ID cards</title>
<style>
@page { size: A4 portrait; margin: 8mm; }
* { box-sizing: border-box; }
body { font-family: Arial, sans-serif; color: #000; margin: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.sheet { display: grid; grid-template-columns: repeat(3, 54mm); grid-auto-rows: 86mm; gap: 4mm; justify-content: center; page-break-after: always; }
.sheet:last-child { page-break-after: auto; }
.card { position: relative; width: 54mm; height: 86mm; overflow: hidden; outline: 0.2mm dashed #999; text-align: center; font-size: 6.5pt; }
.card.blank { outline: none; }
.band { display: flex; align-items: center; gap: 1.5mm; padding: 1.5mm 2mm; background: ${BAND}; color: #fff; text-align: left; min-height: 13mm; }
.band.thin { min-height: 4mm; padding: 0; }
.band b { display: block; font-size: 7pt; line-height: 1.15; }
.band span { display: block; font-size: 5.5pt; }
.logo { width: 9mm; height: 9mm; object-fit: contain; background: #fff; border-radius: 50%; }
.kind { margin: 1.2mm 0 1mm; font-size: 6pt; font-weight: bold; letter-spacing: 0.4pt; text-transform: uppercase; color: ${BAND}; }
.photo { display: block; width: 21mm; height: 25mm; margin: 0 auto; object-fit: cover; border: 0.3mm solid ${BAND}; }
.photo.empty { display: flex; align-items: center; justify-content: center; color: #888; }
.name { margin: 1.2mm 1.5mm 0; font-size: 8pt; font-weight: bold; line-height: 1.15; }
.name-bn { margin: 0.3mm 0 0; font-size: 7pt; }
table { width: calc(100% - 4mm); margin: 1.2mm 2mm 0; border-collapse: collapse; text-align: left; }
th { width: 40%; padding: 0.3mm 0; font-weight: normal; color: #444; vertical-align: top; }
td { padding: 0.3mm 0; font-weight: bold; vertical-align: top; }
.back table { margin-top: 3mm; }
.back th { width: 38%; }
.return { margin: 3mm 2mm 0; font-size: 6pt; line-height: 1.3; }
.qr { position: absolute; left: 0; right: 0; bottom: 14mm; }
.qr svg { width: 15mm; height: 15mm; }
.sign { position: absolute; left: 0; right: 0; bottom: 7mm; }
.sign span { display: inline-block; width: 30mm; border-top: 0.2mm solid #000; padding-top: 0.5mm; font-size: 6pt; }
.foot { position: absolute; left: 0; right: 0; bottom: 0; padding: 0.8mm; background: ${BAND}; color: #fff; font-size: 6pt; font-weight: bold; letter-spacing: 0.3pt; }
</style></head><body>
${pages}
</body></html>`;
};

export type {
  CardHolder,
  CardSnapshot,
  CardSummary,
  EmployeeCardRow,
  EmployeeCardSnapshot,
  PrintedCard,
  StudentCardList,
  StudentCardRow,
  StudentCardSnapshot,
};
export { backOrder, CARDS_PER_PAGE, idCardsHtml, longDate, MAX_PRINT };
