# WorldLink Staff Rate Overview

A static GitHub Pages site based on the uploaded WorldLink Rate Calculator HTML.

## Included
- Retail package rates and 1M / 3M / 6M / 12M terms
- IPTV and STB options
- Beacon router selection and eligibility limits
- BIZ 24 packages, Access Points and ATV options
- Itemised total payable with refundable and non-refundable amounts
- Mobile share-link and print actions

## Publish
The GitHub Actions workflow in `.github/workflows/pages.yml` deploys the root site to GitHub Pages. If Pages is not enabled yet, check **Repository Settings → Pages** and select **GitHub Actions** as the build and deployment source.

## Staff distribution and access
This repository is currently public. Therefore, the source HTML and published Pages website are publicly accessible; sharing the link only with staff does not restrict access. `robots.txt` is only a request to search engines and is not security. Do not publish confidential or staff-restricted rates here. For genuine staff-only access, move this site to an approved private hosting platform or use an eligible private Pages setup under your organization's GitHub plan.

## Updating rates
Edit `index.html` and commit the change. The same Pages URL will update after the workflow deploys.

## Rate integrity
Package rates and calculator rules are retained from the uploaded source file. Verify against the latest authorized WorldLink rate circular before staff distribution.

## NBU-6 performance console (`aop-dashboard.html`)
Daily update, KPI scorecard, AOP tracking (month / quarter / year), new-location expansion (DOTI, BTDI, LWNG, ACHM, BJRA, BHNJ, DRCL), activity log and the FY 83-84 AOP file.

- **Setup:** run `aop-dashboard-setup.sql` once in the Supabase SQL Editor (after `supabase-setup.sql`).
- **Sign-in:** the same WorldLink admin account as `admin.html`. Entries are stored in `aop_dashboard_docs` and only active admins can read or change them.
- **Access levels:** run `aop-dashboard-roles.sql` once (after the setup file). Admins then add people by email in the dashboard's Admin panel as Editor, Technical (technical KPIs and notes only) or Viewer.
- **Note:** the AOP targets and actuals from the source file are built into the HTML, so they are public like the rest of this repository.
