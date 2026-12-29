/** Whether a question waits for an answer, and the page's own keys should rest. The kit's dialogs are not `<dialog>` elements, and leave the page once they are closed. */
export const isDialogOpen = () => document.querySelector('dialog[open], [role="dialog"], [role="alertdialog"]') !== null
