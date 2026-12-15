chrome.storage.local.get('quietType.personalData.v1', value => {
  document.getElementById('result').textContent = JSON.stringify(value['quietType.personalData.v1'] || {});
});
