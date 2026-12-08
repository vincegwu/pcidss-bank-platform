import { toast } from "react-toastify";

// One <ToastContainer /> is rendered in App.js; these helpers keep the options in one place.
const options = {
  position: "top-center",
  autoClose: 2500,
  hideProgressBar: false,
  closeOnClick: true,
  pauseOnHover: true,
  draggable: true,
};

export const notifySuccess = (message) => toast.success(message || "Done", options);

export const notifyError = (errorOrMessage) => {
  const message =
    typeof errorOrMessage === "string"
      ? errorOrMessage
      : (errorOrMessage && errorOrMessage.message) || "Something went wrong.";
  toast.error(message, options);
};
