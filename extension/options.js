const userInput = document.getElementById("user");
const tokenInput = document.getElementById("token");
const status = document.getElementById("status");

chrome.storage.local.get(["user", "token"], ({ user, token }) => {
  if (user) userInput.value = user;
  if (token) tokenInput.value = token;
});

document.getElementById("save").addEventListener("click", () => {
  chrome.storage.local.set(
    { user: userInput.value.trim(), token: tokenInput.value.trim() },
    () => {
      status.textContent = "Saved";
      setTimeout(() => (status.textContent = ""), 2000);
    }
  );
});
