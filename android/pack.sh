#!/bin/bash
# Раскладывает папку site: общее в pack/all, своё каждому приложению. Так в APK нет чужих фото и шрифтов.
set -e
S=site; P=pack; rm -rf $P; mkdir -p $P/all $P/gorizont/{img,fonts} $P/akme/{img,fonts}
cp $S/{privacy.html,config.js,account.js,plus.js,trainer.js,live.js,guard.js} $P/all/
[ ! -d $S/voice ] || cp -r $S/voice $P/all/
if [ -d $S/pose ]; then
  cp -r $S/pose $P/all/
  # запасная сборка для движков старше 2021 года скачивается, только если понадобится (trainer.js)
  rm -f $P/all/pose/wasm/*nosimd*
fi
cp $S/{index.html,icon.svg,manifest.webmanifest} $P/gorizont/
cp $S/img/{ozero,pero,gryada,gora}.jpg $S/img/authors.txt $P/gorizont/img/
cp $S/fonts/onest*.woff2 $P/gorizont/fonts/
mkdir -p $P/akme/disciplina && cp $S/disciplina/{index.html,icon.svg,manifest.webmanifest} $P/akme/disciplina/
cp $S/img/{sila,mel,ganteli}.jpg $S/img/authors.txt $P/akme/img/
cp $S/fonts/{golos,sofia}*.woff2 $P/akme/fonts/
# каждое фото и шрифт со страницы обязаны лежать в своём приложении
for x in gorizont:index.html akme:disciplina/index.html; do
  a=${x%%:*}; for f in $(grep -oE "(img|fonts)/[a-z-]+\.(jpg|woff2)" $P/$a/${x#*:} | sort -u); do test -f $P/$a/$f || { echo "::error::$a: нет файла $f"; exit 1; }; done
done
du -sh $P/*
