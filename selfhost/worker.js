importScripts('../background.js', 'requests.js');

chrome.action.onClicked.addListener(async tab => {
  const campaign = tab.url?.match(/^https:\/\/www\.dndbeyond\.com\/campaigns\/(\d+)(?:[/?#]|$)/)?.[1];
  await chrome.storage.session.set({runicCampaign: campaign || ''});
  await chrome.runtime.openOptionsPage();
});
