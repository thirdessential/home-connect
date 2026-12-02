/** The API's 409 for an item the user has already reported ("You already have an open report for this item"). */
export const isDuplicateReportError = (message: string): boolean => /already have (an open |a )?report/i.test(message);
