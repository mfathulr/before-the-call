# Data Dictionary: UCI Bank Marketing (`bank-full.csv`)

- **Source:** UCI Machine Learning Repository, Dataset ID 222
- **License:** CC BY 4.0
- **Format:** CSV, semicolon-delimited (`;`)
- **Dimensions:** 45,211 rows, 17 columns (16 input features + 1 binary target)

## Feature Schema & Decision-Time Policy

| Column | Type | Group | Description | Policy | Decision-Time Notes |
| --- | --- | --- | --- | --- | --- |
| `age` | integer | Customer profile | Customer age in years | Include | Known before campaign |
| `job` | categorical | Customer profile | Type of occupation (12 categories including `unknown`) | Include | Known before campaign |
| `marital` | categorical | Customer profile | Marital status (`married`, `divorced`, `single`) | Include | Known before campaign |
| `education` | categorical | Customer profile | Education level (`primary`, `secondary`, `tertiary`, `unknown`) | Include | Known before campaign |
| `default` | categorical | Financial profile | Has credit in default (`yes`, `no`) | Include | Known before campaign |
| `balance` | integer | Financial profile | Average yearly account balance in euros | Include | Known before campaign |
| `housing` | categorical | Financial profile | Has housing loan (`yes`, `no`) | Include | Known before campaign |
| `loan` | categorical | Financial profile | Has personal loan (`yes`, `no`) | Include | Known before campaign |
| `contact` | categorical | Contact context | Contact communication channel (`cellular`, `telephone`, `unknown`) | Conditional | Included in Experiment B only if known at scoring time |
| `day` | integer | Contact context | Last contact day of the month (1 to 31) | Conditional | Included in Experiment B only if scheduled before call |
| `month` | categorical | Contact context | Last contact month of year (`jan` to `dec`) | Conditional | Included in Experiment B only if scheduled before call |
| `pdays` | integer | Campaign history | Days passed since customer was last contacted from a previous campaign (`-1` means not previously contacted) | Include | Requires explicit sentinel indicator for `-1` |
| `previous` | integer | Campaign history | Number of contacts performed before this campaign | Include | Known before campaign |
| `poutcome` | categorical | Campaign history | Outcome of the previous marketing campaign (`failure`, `nonexistent`/`unknown`, `other`, `success`) | Include | Known before campaign |
| `campaign` | integer | Campaign execution | Number of contacts performed during this campaign for this client (includes last contact) | Exclude | Not fully available prior to campaign execution |
| `duration` | integer | Campaign execution | Last contact duration in seconds | Exclude | Severe post-contact leakage; used only in diagnostic leakage demonstration |
| `y` | binary (`yes`/`no`) | Target | Whether the client subscribed to a term deposit (`yes` = 1, `no` = 0) | Target | Observed outcome after campaign |

## Special Handling Notes

1. **`pdays = -1` sentinel:** `-1` is not a numeric duration; it denotes that the customer was never contacted in a prior campaign. Feature engineering will separate this into a binary indicator (`was_previously_contacted`) and a safe numeric representation.
2. **`unknown` categories:** Categorical columns (`job`, `education`, `contact`, `poutcome`) encode missingness explicitly as the string `"unknown"`. These are preserved as informative categories rather than silently imputed away.
3. **Synthetic row IDs:** Because the public dataset contains no operational customer ID, downstream scoring outputs assign deterministic synthetic row IDs (e.g., `ROW-00001`) and never label them as real customer identities.
