# School Management System Education Family

## School Management Software -- Complete Software Requirements & Project README

**Document Type:** Consolidated Software Requirements / Project README\
**Project:** School Management System Education Family School Management
Software\

------------------------------------------------------------------------

## 1. Project Overview

The purpose of this system is to bring almost all administrative,
academic, financial, and communication activities of School Management System
Education Family into a centralized software platform.

The platform is intended to operate as an integrated School ERP / School
Management System. Student admission, student profiles, attendance,
class routines, examinations, results, fee collection, accounting,
payroll, communication, institutional documents, and the public website
should work together using shared and consistent institutional data.

The system must support Head Office and multiple campuses/branches.
System Admin users at Head Office require organization-wide access,
while Branch Admin users must be restricted to their assigned branch or
branches.

### 1.1 Main Functional Areas

-   Student Management
-   Student Fees / Accounts
-   Student & Staff Attendance
-   Routine / Timetable
-   Exam & Result
-   SMS Management
-   Mass Email
-   Financial Accounting
-   Staff Payroll
-   Website / CMS
-   ID Card Generation
-   Certificate Generation
-   Testimonial Management
-   Attestation Management
-   Transfer Certificate (TC)
-   Academic Transcript
-   Notice Board
-   Multi-Branch Management
-   Role-Based Access Control (RBAC)
-   Dashboard, Reports and Administrative Operations

### 1.2 Scope and Source Notes

This README consolidates the original software requirement document and
the additional interface/function areas visible in the 73 screenshots (\Markajul-Furkan-Software\Client-Screenshot)
supplied by the client.

-   The written requirements are the primary source for the business
    requirements.
-   Screenshot-derived items describe visible screens, fields, controls,
    lists, and output examples.
-   A screenshot does not necessarily establish the complete validation
    rule, approval policy, calculation formula, permission, or
    third-party integration.
-   Any item marked for client confirmation must be finalized before its
    detailed implementation.

------------------------------------------------------------------------

## 2. Student Management System

This is the core module of the entire system. All student-related
information and activities will be managed here.

### 2.1 Functional Requirements

-   Student Admission
-   Student Profile
-   Student Search
-   Transfer Certificate (TC) record and workflow
-   Student Leave
-   Admit Card
-   Student listing with search and filters
-   Student personal, guardian/family, contact, emergency contact, and
    academic/enrollment information
-   Online student application listing and application-related actions
-   Student ID information and student photograph

### 2.2 Student Admission and Lifecycle

The system should support the student's journey from admission through
academic activities and, where necessary, certificate or TC issuance.

**Example workflow:**

``` text
Admission
   ↓
Student Profile
   ↓
Class / Section Assignment
   ↓
Fee Setup
   ↓
Attendance
   ↓
Exam
   ↓
Result
   ↓
Certificate / TC
```

The Student Management module must be connected with academic,
attendance, fee, examination, result, communication, and document
modules.

### 2.3 Student Search and Listing

Student listing/search screens should support relevant filters,
including:

-   Branch
-   Academic session
-   Class
-   Section
-   Group/stream, where applicable
-   Student status

The available filters should respect the logged-in user's role and
branch permissions.

------------------------------------------------------------------------

## 3. Student Account / Fee Management

The purpose of this module is student fee collection and fee management.

### 3.1 Fee Types and Policies

-   Tuition Fee
-   Admission Fee
-   Exam Fee
-   Other Fees
-   Full Free
-   Half Free
-   Installment
-   Fine
-   Fee waiver/concession for an individual student
-   Fee estimation for a selected student and academic context

Free/half-free status, installment, and fine can be configured for
individual students according to the institution's approved policy.

### 3.2 Fee Collection and Receipts

-   Fee-head listing and configuration
-   Fee collection
-   Fee/receipt listing
-   Printable collection receipt
-   Student-wise fee ledger
-   Payable, waived, paid, and due amount visibility
-   Fee waiver configuration with amount, notes, and applicable date
    range

### 3.3 Reports

-   Daily Collection Report
-   Audit Report
-   Student-wise Collection Report
-   Collection Report
-   Dues Report
-   Other Financial Reports

Dues reports should support applicable filters such as session, branch,
shift, class, section, and fee category/type.

### 3.4 Important Distinction

**Student Account = Student fee collection and fee balances.**\
**Financial Account = Accounting for the entire school.**

Student fee records and general accounting are separate functional
areas, although the final fee-to-accounting posting workflow must be
confirmed.

------------------------------------------------------------------------

## 4. Student & Staff Attendance

The system will provide two types of attendance.

### 4.1 Student Attendance

Attendance statuses identified in the requirements:

-   Present
-   Absent
-   Late
-   Leave

Student attendance entry should support academic filters and date
selection.

The supplied screenshots also show a warning/confirmation when
attendance is recorded on a configured holiday.

Student absence reports may be sent to parents by SMS/email.

### 4.2 Staff Attendance

Teacher and other staff attendance will also be available.

Screenshot-derived functions include:

-   Employee attendance screens
-   Employee absentee reports
-   Absent-day information
-   An indicator showing whether absentee SMS has been sent

### 4.3 Attendance and Payroll Integration

Attendance and payroll must be connected. If a staff member is absent
beyond the allowed limit, a salary deduction or adjustment can be made
according to the institution's policy.

The attendance threshold, leave treatment, deduction formula, and
approval rules require client confirmation.

------------------------------------------------------------------------

## 5. Routine / Timetable Management

This module manages the school's class routine and teacher schedule.

### 5.1 Functional Requirements

-   Class routine
-   Teacher routine
-   Subject-wise routine
-   Day-wise routine
-   Period-wise routine
-   Holiday
-   Substitute teacher
-   Staff schedule
-   Class-period setup
-   Period timing
-   Break-period configuration

The system should support both regular and substitution timetables.

### 5.2 Teacher Routine Example

``` text
Teacher: Mr. Rahman

09:00 – Mathematics
10:00 – Mathematics
11:00 – Free
12:00 – Science
```

### 5.3 Class Routine Example

  Period   Class 8A
  -------- -------------
  1        Mathematics
  2        English
  3        Science
  4        Bangla

------------------------------------------------------------------------

## 6. Academic Setup and Classroom Support

This section consolidates academic setup functions visible in the client
screenshots and the academic requirements in the original document.

### 6.1 Class Notes

Class notes should support the following visible information:

-   Class
-   Section/group
-   Roll
-   Subject
-   Availability timing
-   Title
-   Attachment
-   Note content

### 6.2 Syllabus Management

-   Syllabus creation
-   Syllabus listing
-   Academic session selection
-   Class-wise syllabus organization

### 6.3 Subject Configuration

The screenshots show subject configuration attributes including:

-   Subject abbreviation/code
-   Master subject
-   CQ
-   MCQ
-   Practical
-   Hifz
-   Third/fourth subject grouping
-   Compulsory subject
-   Seat-related fields

The exact meaning, validation, and academic calculation rules for these
fields should follow the institution's approved academic policy.

------------------------------------------------------------------------

## 7. Exam Scheduling & Result Management

This is a major academic module.

### 7.1 Functional Requirements

-   Exam Schedule
-   Exam Type
-   Marks
-   Grade
-   Result
-   Report Card
-   Exam admit-card listing and print workflow
-   Exam seat-plan listing and management
-   Marks-entry screens
-   Blank marks-sheet download/print
-   Tabulation sheet generation

### 7.2 Exam Types

The original requirement identifies the following exam types:

-   First Term
-   Second Term
-   Tutorial
-   Internal
-   Annual

Different grading patterns and minimum/maximum marks can be defined for
different classes, streams, or media.

### 7.3 Marks Entry and Tabulation

Marks-entry screens should support relevant filters, including:

-   Exam
-   Academic session
-   Class
-   Section
-   Subject

Tabulation sheet output modes visible in the screenshots:

-   Summary
-   Complete

### 7.4 Result Calculation

**Example:**

``` text
Class: 8
Exam: Annual

Bangla  = 75
English = 82
Math    = 90
Science = 78
```

The system can automatically calculate:

-   Total
-   Average
-   Grade
-   GPA / Result

A Report Card can then be generated and sent by email.

**Important:** The exact grading formula, subject weighting, pass
criteria, optional-subject treatment, and result publication rules are
not fully established by the screenshots. They must be approved by the
institution before implementation.

------------------------------------------------------------------------

## 8. SMS Management

This module is used to send SMS to parents/students from the school.

### 8.1 SMS Use Cases

**Result**

> Your child's annual examination result has been published.

**Attendance**

> Your child was absent today.

**Holiday**

> School will remain closed tomorrow.

**Misconduct**

A notification can also be sent if a student has a disciplinary issue.

Other stated SMS purposes include greetings and general school
communications.

### 8.2 Screenshot-Derived Functions

-   Advanced SMS composition screen
-   Message/template controls
-   Message preview
-   Quick SMS to an individual number
-   Quick SMS to selected recipients
-   Sent SMS history/listing
-   Online SMS top-up/balance interface
-   Employee absentee SMS status indicator

### 8.3 Items to Confirm

The screenshots do not establish:

-   SMS gateway/provider
-   Sender ID
-   SMS account ownership
-   Top-up/payment provider
-   Delivery callback behavior
-   Failed-message handling and retry policy

These must be confirmed with the client.

------------------------------------------------------------------------

## 9. Mass Mailing

This module sends emails to multiple recipients at the same time.

### 9.1 Recipient Groups

-   All students
-   A specific class
-   A specific group
-   A specific stream
-   Parents

Bulk emails may also be sent regarding upcoming activities and events.

### 9.2 Example

``` text
Class 10 Students
       ↓
   Bulk Email
       ↓
"Annual Exam starts from 15 November"
```

Report Cards and student absence-related communications may also be sent
by email as described in the relevant modules.

------------------------------------------------------------------------

## 10. Financial Account System

This module is different from the Student Fee System. It is the
accounting system for the entire school.

### 10.1 Voucher Types

-   Payment Voucher
-   Receive Voucher
-   Journal Voucher
-   Contra Voucher

### 10.2 Accounting Reports

-   Voucher Report
-   Trial Balance
-   Balance Sheet
-   Income Statement
-   Cash Book
-   Bank Book
-   Ledger Transaction Report
-   Income-Expense Report

### 10.3 Screenshot-Derived Functions

-   Account record listing
-   New account record entry
-   Ledger record selection
-   Ledger transaction report
-   Income-expense report
-   Bank payslip listing/output associated with employee/payroll
    information

The original requirement describes this as a full accounting system so
that the school can manage accounting through the integrated platform
rather than requiring separate accounting software.

### 10.4 Items to Confirm

The screenshots do not fully specify:

-   Chart of accounts
-   Automatic fee-to-ledger posting
-   Bank integration
-   Bank file format
-   Salary payment execution process

The Head Office and campus accounting model should support separate
branch ledgers/cost centers and authorized consolidated reporting.

------------------------------------------------------------------------

## 11. Staff Payroll Management

This module manages salaries for teachers and other staff.

### 11.1 Functional Requirements

-   Basic Salary
-   Salary Structure
-   Allowance
-   Deduction
-   Waiver
-   PF
-   Monthly Payslip
-   Bank payslip listing/output

### 11.2 Attendance Integration

Salary deduction/waiver can be handled based on attendance. PF,
allowance, and deductions can be calculated according to the approved
salary structure and payroll policy.

### 11.3 Salary Calculation Example

``` text
Basic Salary       = 30,000
House Allowance    =  5,000
Transport          =  2,000
Absent Deduction   = -1,000
PF                 =   -500
--------------------------------
Net Salary         = 35,500
```

The system should support monthly payslip generation.

### 11.4 Employee and Shift Information

Employee/teacher listing screens show search and filtering by applicable
fields such as:

-   Branch
-   Employee type
-   Shift
-   Department
-   Designation
-   Status

Shift configuration screens show:

-   Shift name/code
-   Working day
-   Off-day
-   Start time
-   End time
-   Late threshold
-   Early-leave time

Exact payroll formulas, PF policy, attendance thresholds, leave
treatment, deductions, and bank payslip format require client approval.

------------------------------------------------------------------------

## 12. CMS / School Management System Education Website

The CMS allows the school to manage its own website content through the
Admin Dashboard.

### 12.1 Content Management

-   Menu
-   Page
-   Article
-   Image
-   Banner
-   Notice
-   Event Calendar

Website content and design/display should be customizable. The Admin
should be able to update content without coding.

### 12.2 Example Website Structure

``` text
Website
├── Home
├── About
├── Academics
├── Teachers
├── Events
├── Notice
├── Gallery
└── Contact
```

A public-facing institutional website page is present in the supplied
screenshot set. The complete administrative CMS workflow, page
structure, media management, and publishing permissions still require
confirmation.

------------------------------------------------------------------------

## 13. ID Card Generation

The system should generate student ID cards automatically.

### 13.1 Functional Requirements

-   Student ID card generation
-   Student photograph
-   Institutional logo/identity
-   Student name and ID
-   Class and section
-   Parent information
-   Potential parent photograph, where required
-   Customizable card design/layout
-   Front and back card layouts as represented in the screenshots
-   Print-oriented output

### 13.2 Example ID Card Information

``` text
Institution Logo

[Student Photo]

Name: Rahim Ahmed
ID: STU-2026-001
Class: 8
Section: A
Parent: Mr. Karim
```

The original requirement states that ID cards should be generated with a
single click and that their design/layout can be customized.

------------------------------------------------------------------------

## 14. Certificate Generation

This module automatically generates different school certificates.

### 14.1 Certificate Types

-   Student Certificate
-   Academic Certificate
-   Other Institutional Certificates

Certificate templates should be customizable to reduce manual work and
automate the process.

### 14.2 Generation Workflow

``` text
Student Name
     ↓
Certificate Type
     ↓
Template
     ↓
Generate PDF
     ↓
Print / Download
```

The institution should approve the certificate templates, signatories,
seals, numbering rules, and issue-history requirements.

------------------------------------------------------------------------

## 15. Testimonial Management

This module generates official testimonials for students based on
verified student and academic records.

### 15.1 Functional Requirements

-   Student testimonial request
-   Student identity and enrollment details
-   Academic performance and conduct details, where applicable
-   Customizable testimonial templates
-   Authorized approval and signature
-   Unique certificate/reference number
-   Issue date
-   Generate, print, and download PDF
-   Issue history for authorized verification

### 15.2 Workflow

``` text
Student Record
      ↓
Select Testimonial
      ↓
Verify Details
      ↓
Approval
      ↓
Generate PDF
      ↓
Print / Download
```

The system should retain an issue history so authorized users can verify
previously issued testimonials.

------------------------------------------------------------------------

## 16. Attestation Management

This module manages requests to attest or certify student-related
documents through the institution.

### 16.1 Functional Requirements

-   Attestation request and applicant details
-   Document type
-   Number of copies
-   Verification against available student records
-   Request status:
    -   Pending
    -   Under Review
    -   Approved
    -   Rejected
-   Authorized approver
-   Signature/seal details
-   Attestation date
-   Remarks
-   Reference number
-   Audit history
-   Print or download attested-document cover/certificate where required

### 16.2 Workflow

``` text
Request Submitted
       ↓
Student / Document Verification
       ↓
Authorized Review
       ↓
Approve / Reject
       ↓
Record Attestation
```

Only users with the required permission should be able to approve or
finalize an attestation.

------------------------------------------------------------------------

## 17. Transfer Certificate (TC) Management

This module provides a dedicated workflow for issuing and tracking
Transfer Certificates. The student profile may continue to show the TC
record as part of Student Management.

### 17.1 Functional Requirements

-   TC application and reason for transfer
-   Student identity
-   Class and section
-   Admission number
-   Enrollment history
-   Required verification and clearance status according to school
    policy
-   Approval workflow
-   Authorized signatory
-   Unique TC number
-   Issue date
-   Certificate template
-   TC generation
-   Printing and PDF download
-   Issued, cancelled, or reissued TC history
-   Audit trail

### 17.2 Workflow

``` text
TC Application
      ↓
Verify Student Details
      ↓
Complete Required Clearance
      ↓
Approval
      ↓
Generate TC
      ↓
Issue / Download
```

After a TC is issued, the student's enrollment status should be updated
according to the school's configured policy. Historical academic and
financial records must remain available to authorized users.

------------------------------------------------------------------------

## 18. Academic Transcript Management

This module generates a consolidated academic transcript from verified
examination and result records.

### 18.1 Functional Requirements

-   Student academic history by academic year, class, and examination
-   Subject-wise marks
-   Grades
-   GPA
-   Result status, where available
-   Term-wise result summaries
-   Year-wise result summaries
-   Configurable transcript format
-   Configurable grading display
-   Verification and approval
-   Authorized signature/seal
-   Transcript number
-   Issue date
-   Issue history
-   Generate, print, and download PDF

### 18.2 Workflow

``` text
Select Student
      ↓
Select Academic Period
      ↓
Fetch Verified Results
      ↓
Review Transcript
      ↓
Approve
      ↓
Generate PDF
```

The transcript must use saved result data. Document generation must not
silently change marks or grades.

------------------------------------------------------------------------

## 19. Notice Management

This is the school's online notice board.

### 19.1 Notice Types

-   Exam notice
-   Holiday
-   Fee payment deadline
-   Academic news
-   School events

### 19.2 Notice Publication Flow

``` text
Create Notice
      ↓
Publish
      ↓
Students / Parents / Teachers
      ↓
View Notice
```

The original requirement states that students, parents, and teachers can
access the notice board.

### 19.3 Screenshot-Derived Notice Functions

-   Notice listing
-   Notice creation
-   Title
-   Content
-   Attachment

Notice visibility and recipient targeting must respect the configured
audience and branch permissions.

------------------------------------------------------------------------

## 20. Calendar Event Management

The screenshots show calendar event listing and event creation.

### 20.1 Visible Functions and Fields

-   Event listing
-   Event creation
-   Event description
-   Holiday indicator
-   Date range
-   Recipient/notice-related controls where configured

The institution should confirm whether events are branch-specific or
organization-wide and how events marked as holidays affect student
attendance, staff attendance, routines, and notifications.

------------------------------------------------------------------------

## 21. Dashboard and Administrative Screens

The supplied screenshots show dashboard summary cards and quick
navigation to the main administrative modules.

### 21.1 Listing and Search Screens

Teacher and student listing screens show search/filter controls for
applicable fields such as:

-   Branch
-   Academic session
-   Employee type
-   Shift
-   Department
-   Designation
-   Class
-   Section
-   Status

The actual available filters should depend on the screen and user
permissions.

------------------------------------------------------------------------

## 22. Suggested Sidebar / Navigation Structure

The following is a consolidated navigation structure based on the module
requirements and the supplied reference screens. Menu visibility and
actions must be controlled by the logged-in user's role and permissions.

``` text
Home / Dashboard

HR
├── Staff Management
└── Payroll

Attendance
├── Student Attendance
├── Staff Attendance
├── Employee Absentee Report
└── Leave Applications

Academics
├── Admission
├── Online Applications
├── Students
├── Classes
├── Subjects
├── Class Notes
├── Syllabus
└── Routine / Timetable

Exam
├── Exam Schedule
├── Admit Cards
├── Seat Plan
├── Marks Entry
├── Tabulation Sheet
├── Results
└── Report Cards

Fees
├── Fee Heads
├── Fee Collection
├── Receipts
├── Dues
├── Discounts / Waivers
├── Installments
├── Fee Estimation
└── Reports

Accounts
├── Account Records
├── Payment Voucher
├── Receive Voucher
├── Journal Voucher
├── Contra Voucher
├── Ledger
├── Income-Expense Report
├── Trial Balance
├── Balance Sheet
├── Income Statement
├── Cash Book
└── Bank Book

Communication
├── Advanced SMS
├── Quick SMS
├── SMS History
├── SMS Balance / Top-up
├── Mass Email
├── Notice Board
└── Calendar Events

Administration
├── Branch Management
├── User Management
├── Roles & Permissions
├── System Settings
├── CMS / Website
├── ID Cards
├── Certificates
├── Testimonial
├── Attestation
├── Transfer Certificate
└── Academic Transcript

Support Tickets
Help / Tutorials
```

This navigation is a consolidated proposal, not a claim that every
listed menu item is confirmed as a separate screen. The final sidebar,
labels, and submenu permissions should be approved by the client.

------------------------------------------------------------------------

## 23. How All Modules Are Connected

In a practical School Management System, modules should not work as
completely separate features. They should work as one interconnected
ecosystem.

``` text
                         SCHOOL ERP
                             |
          ┌──────────────────┼──────────────────┐
          |                  |                  |
       Student            Academic           Finance
     Management          Management         Management
          |                  |                  |
      Admission          Routine / Class       Fees
          |                  |                  |
      Student             Examination        Collection
       Profile                |                  |
          |                 Result           Accounting
          |                  |                  |
          └──────────────┬───┘                  |
                         |                      |
                    Attendance ───────────── Payroll
                         |
                    SMS / Email
                         |
                 Parents / Students

Administration supports users, branches, permissions,
documents, notices, website CMS, reports and settings.
```

All modules should use consistent core Student, Academic, Staff, Branch,
and Financial data.

### 23.1 Core Data Relationships

-   Admission creates/updates a student profile.
-   Student profiles connect to branch, academic session, class, and
    section.
-   Student records are used by attendance, fees, exams, results, ID
    cards, and institutional documents.
-   Exam schedules and marks feed result and report-card generation.
-   Verified result records feed academic transcripts.
-   Staff records connect to shift, attendance, payroll, and bank
    payslip outputs.
-   Student fee collections and general accounting remain distinct
    functional areas; their posting relationship must be confirmed.
-   SMS, email, notices, and calendar events communicate information to
    authorized audiences.
-   Branch ownership and RBAC apply across all modules.

------------------------------------------------------------------------

## 24. Who Will Use This Software?

The original document does not provide a final explicit role list. Based
on the modules and the later multi-branch requirements, the following
user types are identified.

### 24.1 Explicitly Defined Administrative Roles

**System Admin (Head Office / Global Scope)**

-   Full system configuration
-   User, role, and permission administration
-   Branch creation or deactivation
-   Authorized access across Head Office and all campuses
-   Branch-wise and consolidated dashboards/reports
-   Global academic, financial, communication, CMS, integration, and
    security settings
-   Assign/revoke Branch Admin access
-   Audit administrative actions

**Branch Admin (Assigned Branch Scope)**

-   Manage students, admission, classes, attendance, exams, results,
    fees, staff, local payroll, notices, and other enabled modules only
    for assigned branch(es)
-   View branch-specific dashboards, transactions, reports, documents,
    and communication recipients
-   Manage branch users within delegated permissions
-   Cannot create System Admin users or elevate own privileges
-   Cannot access another branch's restricted data without separately
    granted and audited permission
-   Cannot change global system settings or organization-wide
    configuration

### 24.2 Other Operational User Types

The original requirement identifies these as possible user types
inferred from the operational modules, not as a finalized
role/permission matrix:

-   Accountant
-   Teacher
-   HR/Payroll
-   Exam Controller
-   Reception/Cashier
-   Student
-   Parent

The client must approve the final roles and permission matrix before
implementation.

------------------------------------------------------------------------

## 25. Multi-Branch Management & Role-Based Access Control

All previously defined modules and workflows remain applicable, with
branch-level ownership, access control, and centralized Head Office
supervision.

### 25.1 Organization Structure

The requirement identifies these locations:

1.  Head Office
2.  Mugda Campus
3.  Narayanganj Campus
4.  Uttara Campus
5.  Banasree Campus
6.  Mirpur Campus
7.  Any other branch, when added

The requirement describes six current locations including Head Office,
and lists five campuses plus provision for any additional branch.

Each location must have:

-   Unique Branch ID/code
-   Branch name
-   Address
-   Contact details
-   Active/inactive status
-   Designated administrators

Head Office is both a managed location and the central authority for all
branches.

### 25.2 Administrative Roles and Scope

#### System Admin -- Head Office / Global Scope

-   Full system configuration and user/role/permission administration
-   Create or deactivate branches
-   View, create, update, approve, and report on authorized records
    across Head Office and all campuses
-   Switch between individual branch views and consolidated all-branch
    dashboards/reports
-   Control global academic settings, financial policies, communication
    templates, CMS settings, integrations, and security configuration
-   Assign or revoke Branch Admin access
-   Audit administrative actions

#### Branch Admin -- Assigned Branch Scope

-   Manage students, admission, classes, attendance, exams, results,
    fees, staff, local payroll, notices, and other enabled modules only
    for assigned branch(es)
-   View only assigned branch dashboards, transactions, reports,
    documents, and communication recipients
-   Manage branch users only within delegated permissions
-   Cannot create System Admin users or elevate own privileges
-   Cannot view, modify, export, or approve another branch's restricted
    data unless explicitly granted separate audited cross-branch
    permission by System Admin
-   Cannot change global settings, branch definitions, security
    policies, or organization-wide configurations

### 25.3 Role and Permission Matrix

The original requirement defines the following System Admin and Branch
Admin access rules:

  -----------------------------------------------------------------------
  Operation               System Admin            Branch Admin
  ----------------------- ----------------------- -----------------------
  Head Office and all     Full access             Assigned branch only
  branch records                                  

  Create / deactivate     Allowed                 Not allowed
  branches                                        

  Global system settings  Allowed                 Not allowed

  Branch operational      All branches            Assigned branch only
  modules                                         

  Manage users and roles  All branches / global   Delegated branch users
                                                  only

  Financial and academic  Branch-wise +           Assigned branch only
  reports                 consolidated            

  Cross-branch student    Authorize / oversee     Request / act only as
  transfer                                        permitted

  Audit logs              Organization-wide       Own branch if granted
  -----------------------------------------------------------------------

Other roles and their permissions must be defined and approved by the
client.

### 25.4 Branch Data Isolation and Security

-   Every branch-owned record (student, staff, attendance, class, exam,
    result, fee, voucher, payroll, notice, document, etc.) must store a
    valid `branch_id`.
-   Authorization must be enforced server-side for every API, query,
    export, upload, download, background job, and report.
-   Hiding UI menus alone is insufficient.
-   Use role-based access control (RBAC) combined with branch-scoped
    authorization.
-   Apply default-deny behavior when permission or branch assignment is
    missing.
-   Prevent unauthorized access by guessing record IDs, modifying
    request parameters, or changing the selected branch in the
    interface.
-   Record audit trails for sensitive create/update/delete operations,
    approvals, role changes, transfers, exports, and login/security
    events.
-   Audit records should include actor, branch, timestamp, and action.
-   Require secure authentication, password protection, session
    management, and appropriate reauthentication for sensitive
    administrative actions.

### 25.5 Cross-Branch Workflows and Reporting

-   System Admin can filter operational and financial dashboards by
    branch or view consolidated totals without double counting.
-   Branch-to-branch student transfers must follow an approval workflow.
-   Transfers must preserve previous branch history.
-   Duplicate active enrollment must be prevented unless policy allows
    it.
-   Shared master data (academic years, classes, fee categories,
    templates, etc.) must distinguish global defaults from
    branch-specific overrides.
-   Shared data and overrides must be permission-controlled.
-   SMS/email and notices must target recipients within the sender's
    authorized branch scope; System Admin may target all branches.
-   Head Office accounting and campus accounting should support separate
    branch ledgers/cost centers and authorized consolidated reporting.
-   Exports, generated ID cards, certificates, testimonials,
    transcripts, and TC documents must respect branch ownership and
    configured approval/signature rules.

### 25.6 Example Access Scenarios

1.  A Mugda Campus Branch Admin logs in: only Mugda students, staff,
    fees, attendance, results, and reports are accessible.
2.  A Mirpur Campus Branch Admin attempts to open a Narayanganj student
    record using a direct URL or API request: access is denied and the
    event can be logged.
3.  A System Admin selects "All Branches": consolidated enrollment,
    collections, expenses, payroll, and academic summaries are displayed
    with branch filters.
4.  A student moves from Uttara Campus to Banasree Campus: the
    authorized transfer workflow updates branch ownership while
    retaining the full historical audit trail.

### 25.7 Acceptance Criteria

-   All six current locations can be configured and identified uniquely.
-   System Admin can access and administer Head Office plus every
    branch, subject to explicit high-risk approval controls where
    configured.
-   Branch Admin can access only assigned branch records across every
    module and API.
-   Cross-branch access attempts are rejected at the backend, including
    direct URLs and exports.
-   Consolidated and branch-wise reports reconcile correctly.
-   Role changes, branch assignment changes, and transfers are traceable
    in audit logs.

------------------------------------------------------------------------

## 26. Additional Features Identified from Client Screenshots

This section supplements the written requirements with additional
screens and functions identified from the 73 screenshots supplied by the
client. These are screenshot-based observations. Where a screenshot does
not establish a complete business rule, the relevant policy must be
confirmed with the client.

### 26.1 Dashboard, Student and Admission Management

-   Dashboard summary cards
-   Quick navigation to main administrative modules
-   Teacher and student listing screens
-   Search and filters for branch, academic session, employee type,
    shift, department, designation, class, section, and status, where
    applicable
-   Student admission/profile forms containing personal details
-   Guardian/family information
-   Contact details
-   Emergency contact information
-   Academic/enrollment details
-   Online student application listing and application-related action
    controls
-   Student ID card output showing institutional identity, student
    photograph, and student details
-   Front and back ID card layouts

### 26.2 Employee, Shift, Attendance and Holiday Management

-   Employee shift configuration
-   Shift name/code
-   Working day and off-day
-   Start time and end time
-   Late threshold
-   Early-leave time
-   Employee attendance
-   Employee absentee report
-   Absent-day information
-   Indicator showing whether absentee SMS has been sent
-   Student attendance entry with academic filters and date selection
-   Warning/confirmation when attendance is recorded on a configured
    holiday
-   Holiday records with applicability options for students, teachers,
    and staff
-   Leave application listing and management screens

### 26.3 Academic Setup and Classroom Support

-   Class routine and class-period setup
-   Period timing
-   Break-period configuration
-   Class notes with class, section/group, roll, subject, availability
    timing, title, attachment, and note content
-   Syllabus creation and listing by academic session and class
-   Subject configuration with abbreviation/code, master subject, CQ,
    MCQ, practical, Hifz, third/fourth subject grouping, compulsory
    subject, and seat-related fields

### 26.4 Examination and Result Operations

-   Exam schedule listing
-   Exam schedule creation screens with academic and class-related
    filters
-   Exam admit-card student listing
-   Print-oriented admit-card workflow
-   Exam seat-plan listing and management
-   Marks-entry screens with exam/session/class/section/subject filters
-   Download or print a blank marks sheet
-   Tabulation sheet generation
-   Summary and Complete output modes

The screenshots demonstrate these screens and output options. The exact
grading formula, subject weighting, pass criteria, optional-subject
treatment, and result publication rules remain subject to the academic
policy approved by the institution.

### 26.5 Student Fees and Collection

-   Fee-head listing and configuration screens
-   Fee collection and receipt listing
-   Printable receipt output
-   Collection reports
-   Student-wise collection information
-   Dues reports with filters such as session, branch, shift, class,
    section, and fee category/type
-   Student fee ledger showing payable, waived, paid, and due amounts
-   Student fee waiver configuration with amount, notes, and applicable
    date range
-   Fee estimation screen for reviewing expected fees in a selected
    student/academic context

### 26.6 Accounting and Payroll Screens

-   Account record listing
-   New account record entry
-   Ledger record selection
-   Ledger transaction report screens
-   Income-expense report screen
-   Bank payslip listing/output screen associated with employee/payroll
    information

The screenshots do not fully specify the chart of accounts, automatic
fee-to-ledger posting, bank file format, bank integration, or salary
payment execution process. These items should be confirmed before
implementation.

### 26.7 SMS, Notice and Calendar Event Management

-   Advanced SMS composition screen
-   Message/template controls
-   Message preview
-   Quick SMS to an individual number or selected recipients
-   Sent SMS history/listing
-   Online SMS top-up/balance interface
-   Notice listing
-   Notice creation with title, content, and attachment fields
-   Calendar event listing
-   Event creation
-   Event description
-   Holiday indicator
-   Date range
-   Recipient/notice-related controls where configured

The SMS gateway/provider, sender ID, top-up payment provider, delivery
callback behavior, and failure/retry policy are not established by the
screenshots and require client confirmation.

### 26.8 Institutional Documents and Public Website

-   Sample generated student ID card layouts
-   Sample Transfer Certificate output
-   Sample Attestation output
-   Sample Testimonial output
-   Public-facing institutional website page

The written requirement already includes Certificate Generation,
Testimonial, Attestation, Transfer Certificate, Academic Transcript, and
Website/CMS. The screenshots provide visible examples for selected
document outputs and a public website page, but do not clearly show the
complete administrative CMS workflow or a transcript output.

------------------------------------------------------------------------

## 27. Items Requiring Client Confirmation

The following points must be clarified and approved by the client. They
are not treated as finalized business rules in this README.

1.  Confirm the final user roles and permission matrix for System Admin,
    Branch Admin, Accountant, Teacher, HR/Payroll, Exam Controller,
    Cashier, Student, and Parent.
2.  Confirm whether students and parents need separate authenticated
    portals or mobile applications, or whether notices and notifications
    are sufficient.
3.  Confirm the complete online admission/application workflow, required
    documents, and approval steps.
4.  Provide official grading rules, GPA calculations, subject weighting,
    optional/fourth-subject rules, and report-card formats.
5.  Confirm fee policies: due dates, installments, fines, concessions,
    refunds, receipt cancellation, and approval requirements.
6.  Confirm the chart of accounts and how student fee collections should
    be posted into general accounting.
7.  Confirm payroll formulas, PF policy, attendance thresholds, leave
    treatment, deductions, and bank payslip format.
8.  Confirm SMS/email service providers, account ownership, sender ID,
    top-up/payment process, and delivery reporting.
9.  Confirm website pages, CMS editor features, media management, and
    content publication permissions.
10. Approve document templates, signatories, seals, numbering rules, and
    issue-history requirements for certificates, testimonials,
    attestation, TC, and transcript.
11. Confirm legacy data migration scope, historical academic years,
    attachments, and validation responsibility.
12. Confirm whether calendar events, holidays, academic settings, and
    master data are global or branch-specific.
13. Confirm the fee-to-accounting posting policy, bank integration/file
    requirements, and salary disbursement process.
14. Confirm the final branch list, branch codes, contact details, and
    branch administrators.

**Scope distinction:** The original written requirements remain the
primary requirements. Additional points in Section 26 are derived from
visible client screenshots. A visible screen or button is evidence of an
interface/function area, but does not by itself define every validation,
business rule, permission, or backend integration.

------------------------------------------------------------------------

## 28. Development and Delivery Considerations

The requirements describe the functional scope, but do not prescribe a
final technology stack, hosting provider, deployment topology, database
engine, third-party vendor, or delivery timeline. These technical
decisions should be documented separately after technical discovery and
client approval.

Before development of each module, the implementation team should
confirm:

-   Approved workflows and business rules
-   User roles and permissions
-   Branch ownership and data visibility
-   Required fields and validation rules
-   Approval and audit requirements
-   Reports, exports, and printable outputs
-   External integrations and credentials ownership
-   Existing/legacy data migration requirements
-   Acceptance criteria and responsible approver

A module should not be considered complete solely because its screen is
implemented. Its authorized workflows, backend access control, data
integrity, reports, and relevant outputs must also be tested.

------------------------------------------------------------------------

## 29. Overall System Summary

In simple language, this is a School ERP / Management System where
almost the entire school operation---from Student Admission to
Attendance, Fees, Exam, Result, Accounting, Payroll, Communication,
Website, Certificates, and Notices---can be managed from a single
platform.

From a functional perspective, the software can be grouped into five
major domains:

### 29.1 Student Module

-   Admission
-   Profile
-   Search
-   Leave
-   TC
-   ID Card
-   Certificate
-   Testimonial
-   Attestation
-   Academic Transcript

### 29.2 Academic Module

-   Class
-   Section
-   Subject
-   Teacher
-   Class Notes
-   Syllabus
-   Routine
-   Exam
-   Marks
-   Result
-   Report Card
-   Admit Card
-   Seat Plan
-   Tabulation Sheet

### 29.3 Finance Module

-   Student Fees
-   Fee Collection
-   Payment
-   Fine
-   Discount / Waiver
-   Installment
-   Accounting
-   Voucher
-   Ledger
-   Financial Reports
-   Payroll
-   Payslip

### 29.4 Communication Module

-   SMS
-   Email
-   Notice
-   Calendar Events
-   Parent/Student Notifications
-   Website CMS

### 29.5 Administration Module

-   Branches
-   Staff
-   Attendance
-   Shift
-   Leave
-   Roles and Permissions
-   Reports
-   System Settings
-   Audit Logs
-   Document Templates

------------------------------------------------------------------------

## 30. Requirement Baseline and Change Control

This README is the consolidated functional requirement baseline prepared
from the supplied written requirement document and client screenshots.

Any later change to a module, workflow, permission, calculation, report,
integration, document template, or branch policy should be reviewed and
recorded as a requirement change. The client should approve changes that
affect scope or business rules before implementation.

### 30.1 Requirement Classification

-   **Written requirement:** Explicitly stated in the original
    requirement document.
-   **Screenshot observation:** A screen, field, action, or output
    visibly represented in the supplied screenshots.
-   **Inferred user type / navigation proposal:** A reasonable
    organization of system access or menus based on the requirements,
    not yet an approved final specification.
-   **Pending confirmation:** A policy, calculation, integration,
    permission, or workflow that the source material does not define
    completely.

### 30.2 Completion Principle

The project should be accepted against approved module-level workflows
and acceptance criteria, including:

-   Correct student and academic records
-   Accurate fee and accounting records
-   Attendance and payroll integration according to approved policy
-   Correct examination and result calculations
-   Authorized branch-level data access
-   Traceable approvals and sensitive actions
-   Reliable document generation and issue history
-   Correct recipient targeting for SMS, email, and notices
-   Accurate branch-wise and consolidated reporting

------------------------------------------------------------------------

**End of Document**\
**Project:** School Management System Education Family School Management Software
